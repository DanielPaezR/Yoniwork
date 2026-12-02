// Eventos y reservas (sobre todo La Estación). Yoni y el encargado del
// negocio los manejan. El anticipo de una reserva entra a Finanzas al
// registrarlo; cuando el cliente llega se le abre la cuenta en la caja con
// su consumo mínimo y el anticipo para descontar al cobrar.
const express = require('express');
const { pool, transaccion } = require('../db');
const { autenticar, puedeVerNegocio } = require('../middleware/auth');
const { hoyColombia, masDias, esFecha } = require('../helpers/fechas');

const r = express.Router();
r.use(autenticar);

const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ESTADOS = ['pendiente', 'confirmada', 'llego', 'no_llego', 'cancelada'];
const ACTIVAS = `('pendiente', 'confirmada', 'llego')`;

class ErrorNegocio extends Error {
  constructor(msg, estado = 400) { super(msg); this.estado = estado; }
}
const h = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof ErrorNegocio) return res.status(e.estado).json({ error: e.message });
    throw e;
  }
};
const num = (v, def = null) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? def : Number(v));
const texto = (v, max = 100) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const hora = v => (typeof v === 'string' && HORA_RE.test(v.slice(0, 5)) ? v.slice(0, 5) : null);

function negocioPermitido(req, valor) {
  const id = Number(valor || req.usuario.negocio_id);
  if (!id) throw new ErrorNegocio('Elige el negocio');
  if (!puedeVerNegocio(req.usuario, id)) throw new ErrorNegocio('No tienes acceso a este negocio', 403);
  return id;
}
async function filaDeNegocio(db, tabla, id, req, bloquear = false) {
  const { rows: [f] } = await db.query(`SELECT * FROM ${tabla} WHERE id = $1 ${bloquear ? 'FOR UPDATE' : ''}`, [id]);
  if (!f) throw new ErrorNegocio('No existe', 404);
  if (!puedeVerNegocio(req.usuario, f.negocio_id)) throw new ErrorNegocio('Sin acceso', 403);
  return f;
}

const COLS_EVENTO = `e.id, e.negocio_id, e.nombre, e.fecha, to_char(e.hora, 'HH24:MI') AS hora, e.descripcion,
  e.cobra_cover, e.cover::float AS cover, e.activo`;

// ==================== EVENTOS ====================
r.get('/eventos', h(async (req, res) => {
  const negocioId = negocioPermitido(req, req.query.negocio_id);
  const desde = esFecha(req.query.desde) ? req.query.desde : masDias(hoyColombia(), -1);
  const { rows } = await pool.query(
    `SELECT ${COLS_EVENTO},
            (SELECT COUNT(*) FROM reservas r WHERE r.negocio_id = e.negocio_id AND r.fecha = e.fecha AND r.estado IN ${ACTIVAS})::int AS reservas
     FROM eventos e WHERE e.negocio_id = $1 AND e.activo AND e.fecha >= $2 ORDER BY e.fecha LIMIT 40`, [negocioId, desde]);
  res.json(rows);
}));

function limpiarEvento(b) {
  const e = {};
  if (b.nombre !== undefined) e.nombre = texto(b.nombre);
  if (b.fecha !== undefined) { if (!esFecha(b.fecha)) throw new ErrorNegocio('Fecha inválida'); e.fecha = b.fecha; }
  if (b.hora !== undefined) e.hora = hora(b.hora);
  if (b.descripcion !== undefined) e.descripcion = texto(b.descripcion, 1000);
  if (b.cobra_cover !== undefined) e.cobra_cover = !!b.cobra_cover;
  if (b.cover !== undefined) e.cover = Math.max(0, num(b.cover, 0)) || null;
  if (b.activo !== undefined) e.activo = !!b.activo;
  if (e.cobra_cover && !(e.cover > 0)) throw new ErrorNegocio('Escribe el valor del cover');
  return e;
}

r.post('/eventos', h(async (req, res) => {
  const negocioId = negocioPermitido(req, req.body.negocio_id);
  const e = limpiarEvento(req.body);
  if (!e.nombre || !e.fecha) throw new ErrorNegocio('Falta el nombre o la fecha');
  const { rows: [ya] } = await pool.query('SELECT id FROM eventos WHERE negocio_id = $1 AND fecha = $2 AND activo', [negocioId, e.fecha]);
  if (ya) throw new ErrorNegocio('Ya hay un evento ese día');
  const cols = ['negocio_id', ...Object.keys(e)];
  const { rows: [nuevo] } = await pool.query(
    `INSERT INTO eventos (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING id`,
    [negocioId, ...Object.values(e)]);
  res.status(201).json(nuevo);
}));

r.put('/eventos/:id', h(async (req, res) => {
  await filaDeNegocio(pool, 'eventos', req.params.id, req);
  const e = limpiarEvento(req.body);
  if ('nombre' in e && !e.nombre) throw new ErrorNegocio('Escribe el nombre');
  const cols = Object.keys(e);
  if (cols.length) {
    await pool.query(`UPDATE eventos SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`, [req.params.id, ...Object.values(e)]);
  }
  res.json({ ok: true });
}));

// ==================== RESERVAS ====================
const COLS_RESERVA = `r.id, r.negocio_id, r.evento_id, r.mesa_id, m.nombre AS mesa, m.zona_id, z.nombre AS zona, z.color AS zona_color,
  r.fecha, to_char(r.hora, 'HH24:MI') AS hora, r.cliente_nombre, r.cliente_telefono, r.personas,
  r.anticipo::float AS anticipo, r.consumo_minimo::float AS consumo_minimo, r.estado, r.notas, r.creado_en,
  (SELECT c.id FROM cuentas_mesa c WHERE c.reserva_id = r.id AND c.estado <> 'anulada' ORDER BY c.id DESC LIMIT 1) AS cuenta_id`;

// Todo lo de una noche: evento, reservas y covers vendidos.
r.get('/reservas', h(async (req, res) => {
  const negocioId = negocioPermitido(req, req.query.negocio_id);
  const fecha = esFecha(req.query.fecha) ? req.query.fecha : hoyColombia();
  const [evento, reservas, proximas] = await Promise.all([
    pool.query(`SELECT ${COLS_EVENTO} FROM eventos e WHERE e.negocio_id = $1 AND e.fecha = $2 AND e.activo LIMIT 1`, [negocioId, fecha]),
    pool.query(
      `SELECT ${COLS_RESERVA} FROM reservas r LEFT JOIN mesas m ON m.id = r.mesa_id LEFT JOIN zonas z ON z.id = m.zona_id
       WHERE r.negocio_id = $1 AND r.fecha = $2 ORDER BY r.estado IN ('cancelada', 'no_llego'), r.hora NULLS LAST, r.id`, [negocioId, fecha]),
    // Días con reservas o eventos (para marcar el calendario).
    pool.query(
      `SELECT fecha, SUM(reservas)::int AS reservas, bool_or(evento) AS evento FROM (
         SELECT fecha, COUNT(*) AS reservas, false AS evento FROM reservas WHERE negocio_id = $1 AND estado IN ${ACTIVAS}
           AND fecha BETWEEN $2::date - 7 AND $2::date + 60 GROUP BY fecha
         UNION ALL
         SELECT fecha, 0, true FROM eventos WHERE negocio_id = $1 AND activo AND fecha BETWEEN $2::date - 7 AND $2::date + 60
       ) x GROUP BY fecha ORDER BY fecha`, [negocioId, hoyColombia()]),
  ]);
  const ev = evento.rows[0] || null;
  let covers = null;
  if (ev?.cobra_cover) {
    const { rows: [c] } = await pool.query(
      `SELECT COALESCE(SUM(i.cantidad), 0)::int AS cantidad, COALESCE(SUM(i.cantidad * i.precio), 0)::float AS total
       FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id
       WHERE i.evento_id = $1 AND i.estado <> 'anulado' AND c.estado = 'pagada'`, [ev.id]);
    covers = c;
  }
  res.json({ fecha, evento: ev, reservas: reservas.rows, covers, calendario: proximas.rows });
}));

async function mesaLibre(db, negocioId, mesaId, fecha, sinReserva = null) {
  if (!mesaId) return null;
  const { rows: [m] } = await db.query(
    `SELECT m.id, z.consumo_minimo::float AS consumo_minimo FROM mesas m LEFT JOIN zonas z ON z.id = m.zona_id
     WHERE m.id = $1 AND m.negocio_id = $2 AND m.activo`, [mesaId, negocioId]);
  if (!m) throw new ErrorNegocio('Esa mesa no existe');
  const { rows: [ocupada] } = await db.query(
    `SELECT cliente_nombre FROM reservas WHERE mesa_id = $1 AND fecha = $2 AND estado IN ${ACTIVAS} AND id <> COALESCE($3, 0)`,
    [mesaId, fecha, sinReserva]);
  if (ocupada) throw new ErrorNegocio(`Esa mesa ya está reservada para ${ocupada.cliente_nombre}`, 409);
  return m;
}

function limpiarReserva(b) {
  const x = {};
  if (b.cliente_nombre !== undefined) x.cliente_nombre = texto(b.cliente_nombre);
  if (b.cliente_telefono !== undefined) x.cliente_telefono = texto(String(b.cliente_telefono || '').replace(/[^\d+]/g, ''), 30);
  if (b.personas !== undefined) x.personas = Math.max(0, Math.floor(num(b.personas, 0))) || null;
  if (b.hora !== undefined) x.hora = hora(b.hora);
  if (b.consumo_minimo !== undefined) x.consumo_minimo = Math.max(0, num(b.consumo_minimo, 0));
  if (b.notas !== undefined) x.notas = texto(b.notas, 500);
  if (b.estado !== undefined) { if (!ESTADOS.includes(b.estado)) throw new ErrorNegocio('Estado inválido'); x.estado = b.estado; }
  if (b.mesa_id !== undefined) x.mesa_id = num(b.mesa_id);
  if (b.fecha !== undefined) { if (!esFecha(b.fecha)) throw new ErrorNegocio('Fecha inválida'); x.fecha = b.fecha; }
  return x;
}

r.post('/reservas', h(async (req, res) => {
  const negocioId = negocioPermitido(req, req.body.negocio_id);
  const x = limpiarReserva(req.body);
  if (!x.cliente_nombre) throw new ErrorNegocio('Escribe el nombre del cliente');
  if (!x.fecha) throw new ErrorNegocio('Elige la fecha');
  const id = await transaccion(async db => {
    const mesa = await mesaLibre(db, negocioId, x.mesa_id, x.fecha);
    if (x.consumo_minimo === undefined) x.consumo_minimo = mesa?.consumo_minimo || 0;
    const { rows: [ev] } = await db.query('SELECT id FROM eventos WHERE negocio_id = $1 AND fecha = $2 AND activo', [negocioId, x.fecha]);
    const cols = ['negocio_id', 'evento_id', 'usuario_id', ...Object.keys(x)];
    const { rows: [nueva] } = await db.query(
      `INSERT INTO reservas (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING id`,
      [negocioId, ev?.id || null, req.usuario.id, ...Object.values(x)]);
    return nueva.id;
  });
  res.status(201).json({ id });
}));

r.put('/reservas/:id', h(async (req, res) => {
  await transaccion(async db => {
    const actual = await filaDeNegocio(db, 'reservas', req.params.id, req, true);
    const x = limpiarReserva(req.body);
    if ('cliente_nombre' in x && !x.cliente_nombre) throw new ErrorNegocio('Escribe el nombre del cliente');
    const fecha = x.fecha || actual.fecha;
    const mesaId = 'mesa_id' in x ? x.mesa_id : actual.mesa_id;
    const reactivada = x.estado && ['pendiente', 'confirmada', 'llego'].includes(x.estado);
    if (('mesa_id' in x || 'fecha' in x || reactivada) && mesaId) await mesaLibre(db, actual.negocio_id, mesaId, fecha, actual.id);
    if (x.fecha) {
      const { rows: [ev] } = await db.query('SELECT id FROM eventos WHERE negocio_id = $1 AND fecha = $2 AND activo', [actual.negocio_id, x.fecha]);
      x.evento_id = ev?.id || null;
    }
    const cols = Object.keys(x);
    if (cols.length) {
      await db.query(`UPDATE reservas SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`, [actual.id, ...Object.values(x)]);
    }
    res.json({ ok: true });
  });
}));

// Anticipo: { monto, cuenta_id }. Entra a Finanzas como ingreso.
r.post('/reservas/:id/anticipo', h(async (req, res) => {
  const monto = num(req.body.monto, 0);
  if (!(monto > 0)) throw new ErrorNegocio('Escribe el valor del anticipo');
  await transaccion(async db => {
    const reserva = await filaDeNegocio(db, 'reservas', req.params.id, req, true);
    const { rows: [cuenta] } = await db.query(
      `SELECT id, negocio_id FROM cuentas_dinero WHERE id = $1 AND activo AND tipo <> 'datafono'`, [num(req.body.cuenta_id)]);
    if (!cuenta) throw new ErrorNegocio('Elige a qué cuenta llegó el anticipo');
    if (cuenta.negocio_id && cuenta.negocio_id !== reserva.negocio_id && req.usuario.rol !== 'admin') {
      throw new ErrorNegocio('Esa cuenta es de otro negocio', 403);
    }
    const { rows: [cat] } = await db.query(`SELECT id FROM categorias_movimiento WHERE nombre = 'Reservas / anticipos' AND tipo = 'ingreso'`);
    await db.query(
      `INSERT INTO movimientos (tipo, monto, cuenta_id, negocio_id, categoria_id, descripcion, reserva_id, usuario_id)
       VALUES ('ingreso', $1, $2, $3, $4, $5, $6, $7)`,
      [monto, cuenta.id, reserva.negocio_id, cat?.id || null, `Anticipo reserva ${reserva.cliente_nombre}`.slice(0, 200), reserva.id, req.usuario.id]);
    await db.query(
      `UPDATE reservas SET anticipo = anticipo + $2, estado = CASE WHEN estado = 'pendiente' THEN 'confirmada' ELSE estado END WHERE id = $1`,
      [reserva.id, monto]);
    // Si ya tiene la cuenta abierta, se le suma ahí también.
    await db.query(`UPDATE cuentas_mesa SET anticipo = anticipo + $2 WHERE reserva_id = $1 AND estado = 'abierta'`, [reserva.id, monto]);
    res.json({ ok: true });
  });
}));

// Llegó el cliente: se abre (o se toma) la cuenta de su mesa en la caja.
r.post('/reservas/:id/llegada', h(async (req, res) => {
  await transaccion(async db => {
    const reserva = await filaDeNegocio(db, 'reservas', req.params.id, req, true);
    if (['cancelada', 'no_llego'].includes(reserva.estado) && !req.body.forzar) throw new ErrorNegocio('Esa reserva está cancelada');
    const { rows: [turno] } = await db.query(
      `SELECT id FROM turnos_caja WHERE negocio_id = $1 AND estado = 'abierto'`, [reserva.negocio_id]);
    if (!turno) throw new ErrorNegocio('Primero abre la caja de hoy');

    let { rows: [cuenta] } = await db.query(
      `SELECT id, client_uuid FROM cuentas_mesa WHERE reserva_id = $1 AND estado = 'abierta'`, [reserva.id]);
    if (!cuenta && reserva.mesa_id) {
      ({ rows: [cuenta] } = await db.query(
        `SELECT id, client_uuid FROM cuentas_mesa WHERE mesa_id = $1 AND estado = 'abierta' FOR UPDATE`, [reserva.mesa_id]));
      if (cuenta) {
        await db.query(
          `UPDATE cuentas_mesa SET reserva_id = $2, anticipo = $3, consumo_minimo = $4, nombre = COALESCE(nombre, $5) WHERE id = $1`,
          [cuenta.id, reserva.id, reserva.anticipo, reserva.consumo_minimo, reserva.cliente_nombre.slice(0, 60)]);
      }
    }
    if (!cuenta) {
      ({ rows: [cuenta] } = await db.query(
        `INSERT INTO cuentas_mesa (negocio_id, turno_caja_id, mesa_id, nombre, usuario_id, reserva_id, anticipo, consumo_minimo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, client_uuid`,
        [reserva.negocio_id, turno.id, reserva.mesa_id, reserva.cliente_nombre.slice(0, 60), req.usuario.id,
         reserva.id, reserva.anticipo, reserva.consumo_minimo]));
    }
    await db.query(`UPDATE reservas SET estado = 'llego' WHERE id = $1`, [reserva.id]);
    res.json({ cuenta_id: cuenta.id });
  });
}));

module.exports = r;
