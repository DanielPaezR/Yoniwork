// Personal: empleados, cronograma de turnos y nómina.
//
// - Empleados (crear, editar, sueldos): solo Yoni.
// - Cronograma: Yoni y el encargado de cada negocio (ve y mueve los turnos
//   de su negocio, también sin señal).
// - Nómina: Yoni ve y paga todo. El encargado solo ve a los que se pagan
//   por turno en su negocio y les paga con la plata de la caja.
const express = require('express');
const { pool, transaccion } = require('../db');
const { autenticar, requiereRol, puedeVerNegocio } = require('../middleware/auth');
const { hoyColombia, masDias, lunesDe, finDeMes, diasEntre, esFecha } = require('../helpers/fechas');

const r = express.Router();
r.use(autenticar);

// Personal (equipo, turnos y nómina) es de Yoni. En el restaurante el
// encargado no lo ve; en la discoteca la encargada sí anota turnos y pagos.
r.use(['/empleados', '/turnos', '/nomina'], async (req, res, next) => {
  if (req.usuario.rol === 'admin') return next();
  const { rows: [n] } = await pool.query('SELECT tipo FROM negocios WHERE id = $1', [req.usuario.negocio_id || 0]);
  if (n?.tipo === 'discoteca') return next();
  res.status(403).json({ error: 'Esta sección es solo de Yoni' });
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const FORMAS = ['por_turno', 'semanal', 'quincenal', 'mensual'];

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

// ==================== EMPLEADOS ====================
async function listarEmpleados(db, { negocioId, conSueldo, incluirInactivos = false }) {
  const params = [];
  let filtro = incluirInactivos ? 'TRUE' : 'e.activo';
  if (negocioId) {
    params.push(negocioId);
    // Los del negocio y los de otro negocio que tengan turnos aquí este mes.
    filtro += ` AND (e.negocio_id = $1 OR EXISTS (SELECT 1 FROM turnos t WHERE t.empleado_id = e.id AND t.negocio_id = $1
                 AND t.fecha >= (now() AT TIME ZONE 'America/Bogota')::date - 31))`;
  }
  const { rows } = await db.query(
    `SELECT e.id, e.nombre, e.telefono, e.cargo, e.negocio_id, n.nombre AS negocio, e.color, e.forma_pago,
            e.valor_pago::float AS valor_pago, e.horario_fijo, e.activo, e.fecha_inicio,
            COALESCE((SELECT json_agg(json_build_object('dia_semana', h.dia_semana, 'hora_inicio', to_char(h.hora_inicio, 'HH24:MI'),
                       'hora_fin', to_char(h.hora_fin, 'HH24:MI'), 'negocio_id', h.negocio_id) ORDER BY h.dia_semana)
                      FROM horarios_fijos h WHERE h.empleado_id = e.id), '[]') AS horarios
     FROM empleados e LEFT JOIN negocios n ON n.id = e.negocio_id
     WHERE ${filtro}
     ORDER BY e.activo DESC, e.nombre`, params);
  if (!conSueldo) for (const e of rows) { delete e.valor_pago; delete e.telefono; }
  return rows;
}

r.get('/empleados', h(async (req, res) => {
  const esAdmin = req.usuario.rol === 'admin';
  const negocioId = req.query.negocio_id ? negocioPermitido(req, req.query.negocio_id) : (esAdmin ? null : negocioPermitido(req));
  res.json(await listarEmpleados(pool, { negocioId, conSueldo: esAdmin, incluirInactivos: esAdmin && req.query.inactivos === '1' }));
}));

function limpiarEmpleado(b) {
  const e = {};
  if (b.nombre !== undefined) e.nombre = texto(b.nombre);
  if (b.telefono !== undefined) e.telefono = texto(String(b.telefono || '').replace(/[^\d+]/g, ''), 30);
  if (b.cargo !== undefined) e.cargo = texto(b.cargo, 60);
  if (b.negocio_id !== undefined) e.negocio_id = num(b.negocio_id);
  if (b.color !== undefined && /^#[0-9a-f]{6}$/i.test(b.color)) e.color = b.color;
  if (b.forma_pago !== undefined) e.forma_pago = FORMAS.includes(b.forma_pago) ? b.forma_pago : 'quincenal';
  if (b.valor_pago !== undefined) e.valor_pago = Math.max(0, num(b.valor_pago, 0));
  if (b.horario_fijo !== undefined) e.horario_fijo = !!b.horario_fijo;
  if (b.activo !== undefined) e.activo = !!b.activo;
  if (b.fecha_inicio !== undefined && esFecha(b.fecha_inicio)) e.fecha_inicio = b.fecha_inicio;
  return e;
}

function limpiarHorarios(lista) {
  if (!Array.isArray(lista)) return null;
  const vistos = new Set();
  return lista
    .map(x => ({ dia: Math.floor(num(x.dia_semana, 0)), ini: hora(x.hora_inicio), fin: hora(x.hora_fin) }))
    .filter(x => x.dia >= 1 && x.dia <= 7 && x.ini && x.fin && !vistos.has(x.dia) && vistos.add(x.dia));
}

// Cuando cambia el horario fijo, los turnos fijos que vienen (de semanas ya
// llenadas) se rehacen; los que se movieron a mano se respetan.
async function rehacerTurnosFijos(db, empleadoId) {
  const hoy = hoyColombia();
  await db.query(
    `DELETE FROM turnos WHERE empleado_id = $1 AND origen = 'fijo' AND fecha > $2 AND pago_id IS NULL`, [empleadoId, hoy]);
  await db.query(
    `INSERT INTO turnos (empleado_id, negocio_id, fecha, hora_inicio, hora_fin, origen)
     SELECT h.empleado_id, h.negocio_id, s.lunes + (h.dia_semana - 1), h.hora_inicio, h.hora_fin, 'fijo'
     FROM horarios_fijos h
     JOIN empleados e ON e.id = h.empleado_id
     JOIN semanas_generadas s ON s.negocio_id = h.negocio_id
     WHERE h.empleado_id = $1 AND e.activo AND e.horario_fijo
       AND s.lunes + (h.dia_semana - 1) > $2::date AND s.lunes + (h.dia_semana - 1) >= e.fecha_inicio
       AND NOT EXISTS (SELECT 1 FROM turnos t WHERE t.empleado_id = h.empleado_id AND t.fecha = s.lunes + (h.dia_semana - 1))`,
    [empleadoId, hoy]);
}

async function guardarEmpleado(db, id, datos, horarios) {
  const { rows: [e] } = await db.query('SELECT * FROM empleados WHERE id = $1', [id]);
  if (horarios) {
    await db.query('DELETE FROM horarios_fijos WHERE empleado_id = $1', [id]);
    for (const x of horarios) {
      await db.query(
        'INSERT INTO horarios_fijos (empleado_id, negocio_id, dia_semana, hora_inicio, hora_fin) VALUES ($1, $2, $3, $4, $5)',
        [id, e.negocio_id, x.dia, x.ini, x.fin]);
    }
  }
  const tocaHorario = horarios || 'horario_fijo' in datos || 'activo' in datos || 'negocio_id' in datos || 'fecha_inicio' in datos;
  if (tocaHorario) {
    if ('negocio_id' in datos && !horarios) await db.query('UPDATE horarios_fijos SET negocio_id = $2 WHERE empleado_id = $1', [id, e.negocio_id]);
    await rehacerTurnosFijos(db, id);
  }
}

r.post('/empleados', requiereRol('admin'), h(async (req, res) => {
  const d = limpiarEmpleado(req.body);
  if (!d.nombre) throw new ErrorNegocio('Escribe el nombre');
  if (!d.negocio_id) throw new ErrorNegocio('Elige el negocio');
  const horarios = limpiarHorarios(req.body.horarios);
  const id = await transaccion(async db => {
    const cols = Object.keys(d);
    const { rows: [e] } = await db.query(
      `INSERT INTO empleados (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING id`,
      Object.values(d));
    await guardarEmpleado(db, e.id, d, horarios || []);
    return e.id;
  });
  res.status(201).json({ id });
}));

r.put('/empleados/:id', requiereRol('admin'), h(async (req, res) => {
  const d = limpiarEmpleado(req.body);
  if ('nombre' in d && !d.nombre) throw new ErrorNegocio('Escribe el nombre');
  const horarios = limpiarHorarios(req.body.horarios);
  await transaccion(async db => {
    const cols = Object.keys(d);
    if (cols.length) {
      const { rowCount } = await db.query(
        `UPDATE empleados SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
        [req.params.id, ...Object.values(d)]);
      if (!rowCount) throw new ErrorNegocio('No existe', 404);
    }
    await guardarEmpleado(db, req.params.id, d, horarios);
  });
  res.json({ ok: true });
}));

// ==================== CRONOGRAMA ====================
// Llena con los horarios fijos las semanas que se miran por primera vez
// (desde la semana actual y hasta 8 semanas adelante).
async function llenarSemanas(negocioId, desde, hasta) {
  const lunesHoy = lunesDe(hoyColombia());
  const limite = masDias(lunesHoy, 7 * 8);
  for (let l = lunesDe(desde) < lunesHoy ? lunesHoy : lunesDe(desde); l <= hasta && l <= limite; l = masDias(l, 7)) {
    await transaccion(async db => {
      const { rowCount } = await db.query(
        'INSERT INTO semanas_generadas (negocio_id, lunes) VALUES ($1, $2) ON CONFLICT DO NOTHING', [negocioId, l]);
      if (!rowCount) return;
      await db.query(
        `INSERT INTO turnos (empleado_id, negocio_id, fecha, hora_inicio, hora_fin, origen)
         SELECT h.empleado_id, h.negocio_id, $2::date + (h.dia_semana - 1), h.hora_inicio, h.hora_fin, 'fijo'
         FROM horarios_fijos h JOIN empleados e ON e.id = h.empleado_id
         WHERE h.negocio_id = $1 AND e.activo AND e.horario_fijo AND $2::date + (h.dia_semana - 1) >= e.fecha_inicio
           AND NOT EXISTS (SELECT 1 FROM turnos t WHERE t.empleado_id = h.empleado_id AND t.fecha = $2::date + (h.dia_semana - 1))`,
        [negocioId, l]);
    });
  }
}

const COLS_TURNO = `t.id, t.client_uuid, t.empleado_id, t.negocio_id, t.fecha, to_char(t.hora_inicio, 'HH24:MI') AS hora_inicio,
  to_char(t.hora_fin, 'HH24:MI') AS hora_fin, t.nota, t.origen, (t.pago_id IS NOT NULL) AS pagado`;

r.get('/turnos', h(async (req, res) => {
  const negocioId = negocioPermitido(req, req.query.negocio_id);
  const { desde, hasta } = req.query;
  if (!esFecha(desde) || !esFecha(hasta) || diasEntre(desde, hasta) < 0 || diasEntre(desde, hasta) > 62) {
    throw new ErrorNegocio('Rango de fechas inválido');
  }
  await llenarSemanas(negocioId, desde, hasta);
  const { rows } = await pool.query(
    `SELECT ${COLS_TURNO} FROM turnos t WHERE t.negocio_id = $1 AND t.fecha BETWEEN $2 AND $3
     ORDER BY t.fecha, t.hora_inicio, t.id`, [negocioId, desde, hasta]);
  // Turnos de la misma gente en otros negocios esos días (para ver cruces).
  const { rows: otros } = await pool.query(
    `SELECT t.empleado_id, t.fecha, n.nombre AS negocio, to_char(t.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(t.hora_fin, 'HH24:MI') AS hora_fin
     FROM turnos t JOIN negocios n ON n.id = t.negocio_id
     WHERE t.negocio_id <> $1 AND t.fecha BETWEEN $2 AND $3
       AND t.empleado_id IN (SELECT DISTINCT empleado_id FROM turnos WHERE negocio_id = $1 AND fecha BETWEEN $2 AND $3)`,
    [negocioId, desde, hasta]);
  res.json({ turnos: rows, otros_negocios: otros });
}));

async function turnoPorRef(db, ref, req, bloquear = false) {
  const campo = UUID_RE.test(ref) ? 'client_uuid' : 'id';
  if (campo === 'id' && !/^\d+$/.test(ref)) return null;
  const { rows: [t] } = await db.query(
    `SELECT * FROM turnos WHERE ${campo} = $1 ${bloquear ? 'FOR UPDATE' : ''}`, [ref]);
  if (t && !puedeVerNegocio(req.usuario, t.negocio_id)) throw new ErrorNegocio('Sin acceso', 403);
  return t;
}

async function empleadoActivo(db, id) {
  const { rows: [e] } = await db.query('SELECT id, nombre FROM empleados WHERE id = $1 AND activo', [num(id)]);
  if (!e) throw new ErrorNegocio('Ese empleado no existe o está inactivo');
  return e;
}

r.post('/turnos', h(async (req, res) => {
  const b = req.body;
  const negocioId = negocioPermitido(req, b.negocio_id);
  await empleadoActivo(pool, b.empleado_id);
  const ini = hora(b.hora_inicio), fin = hora(b.hora_fin);
  if (!esFecha(b.fecha) || !ini || !fin) throw new ErrorNegocio('Falta la fecha o las horas del turno');
  const uuid = UUID_RE.test(b.client_uuid || '') ? b.client_uuid : null;
  const { rows: [t] } = await pool.query(
    `INSERT INTO turnos (empleado_id, negocio_id, fecha, hora_inicio, hora_fin, nota, client_uuid)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (client_uuid) DO NOTHING RETURNING id`,
    [num(b.empleado_id), negocioId, b.fecha, ini, fin, texto(b.nota, 200), uuid]);
  res.status(t ? 201 : 200).json(t ? { id: t.id } : { duplicado: true });
}));

r.patch('/turnos/:ref', h(async (req, res) => {
  await transaccion(async db => {
    const t = await turnoPorRef(db, req.params.ref, req, true);
    if (!t) throw new ErrorNegocio('Ese turno ya no existe', 404);
    if (t.pago_id) throw new ErrorNegocio('Ese turno ya se pagó: no se puede cambiar');
    const b = req.body, cambios = {};
    if (b.fecha !== undefined) { if (!esFecha(b.fecha)) throw new ErrorNegocio('Fecha inválida'); cambios.fecha = b.fecha; }
    if (b.hora_inicio !== undefined) { cambios.hora_inicio = hora(b.hora_inicio); if (!cambios.hora_inicio) throw new ErrorNegocio('Hora inválida'); }
    if (b.hora_fin !== undefined) { cambios.hora_fin = hora(b.hora_fin); if (!cambios.hora_fin) throw new ErrorNegocio('Hora inválida'); }
    if (b.nota !== undefined) cambios.nota = texto(b.nota, 200);
    if (b.empleado_id !== undefined) cambios.empleado_id = (await empleadoActivo(db, b.empleado_id)).id;
    const cols = Object.keys(cambios);
    if (!cols.length) return res.json({ ok: true });
    await db.query(
      `UPDATE turnos SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, origen = 'manual' WHERE id = $1`,
      [t.id, ...Object.values(cambios)]);
    res.json({ ok: true });
  });
}));

r.post('/turnos/:ref/quitar', h(async (req, res) => {
  const t = await turnoPorRef(pool, req.params.ref, req);
  if (!t) return res.json({ ok: true, ya_no_existe: true });
  if (t.pago_id) throw new ErrorNegocio('Ese turno ya se pagó: no se puede quitar');
  await pool.query('DELETE FROM turnos WHERE id = $1', [t.id]);
  res.json({ ok: true });
}));

// Copia los turnos de una semana a otra (para la gente sin horario fijo).
// No duplica: si la persona ya tiene turno ese día, se salta.
r.post('/turnos/copiar-semana', h(async (req, res) => {
  const negocioId = negocioPermitido(req, req.body.negocio_id);
  const { desde, hacia } = req.body;
  if (!esFecha(desde) || !esFecha(hacia)) throw new ErrorNegocio('Fechas inválidas');
  const origen = lunesDe(desde), destino = lunesDe(hacia);
  const salto = diasEntre(origen, destino);
  if (!salto) throw new ErrorNegocio('Es la misma semana');
  await llenarSemanas(negocioId, destino, masDias(destino, 6));
  const { rowCount } = await pool.query(
    `INSERT INTO turnos (empleado_id, negocio_id, fecha, hora_inicio, hora_fin, nota)
     SELECT t.empleado_id, t.negocio_id, t.fecha + $4::int, t.hora_inicio, t.hora_fin, t.nota
     FROM turnos t JOIN empleados e ON e.id = t.empleado_id
     WHERE t.negocio_id = $1 AND t.fecha BETWEEN $2::date AND $3::date AND e.activo
       AND NOT EXISTS (SELECT 1 FROM turnos x WHERE x.empleado_id = t.empleado_id AND x.negocio_id = t.negocio_id AND x.fecha = t.fecha + $4::int)`,
    [negocioId, origen, masDias(origen, 6), salto]);
  res.json({ copiados: rowCount });
}));

// ==================== NÓMINA ====================
// Periodo (semana, quincena o mes) que contiene una fecha.
function periodoDe(forma, fecha) {
  if (forma === 'semanal') { const l = lunesDe(fecha); return [l, masDias(l, 6)]; }
  const mes = fecha.slice(0, 8);
  if (forma === 'quincenal') return Number(fecha.slice(8)) <= 15 ? [mes + '01', mes + '15'] : [mes + '16', finDeMes(fecha)];
  return [mes + '01', finDeMes(fecha)];
}

function estadoDe(fechaPago, hoy) {
  const dias = diasEntre(hoy, fechaPago);
  return { dias, estado: dias < 0 ? 'vencido' : dias === 0 ? 'hoy' : 'proximo' };
}

async function calcularNomina(db, { negocioId, soloPorTurno }) {
  const hoy = hoyColombia();
  const lista = [];

  // Por turno: se debe cada turno trabajado (hasta hoy) que no se ha pagado,
  // separado por negocio porque cada negocio paga lo suyo.
  const p1 = [hoy];
  if (negocioId) p1.push(negocioId);
  const { rows: porTurno } = await db.query(
    `SELECT e.id AS empleado_id, e.nombre, e.color, e.cargo, e.forma_pago, e.valor_pago::float AS valor_pago,
            n.id AS negocio_id, n.nombre AS negocio,
            COUNT(t.id)::int AS turnos, MIN(t.fecha) AS desde, MAX(t.fecha) AS hasta,
            COALESCE(json_agg(t.fecha ORDER BY t.fecha) FILTER (WHERE t.id IS NOT NULL), '[]') AS fechas
     FROM empleados e
     JOIN negocios n ON n.id = ${negocioId ? '$2' : 'e.negocio_id'}
     LEFT JOIN turnos t ON t.empleado_id = e.id AND t.negocio_id = n.id AND t.pago_id IS NULL AND t.fecha <= $1
     WHERE e.forma_pago = 'por_turno' AND (e.activo OR t.id IS NOT NULL)
       ${negocioId ? 'AND (e.negocio_id = $2 OR t.id IS NOT NULL)' : ''}
     GROUP BY e.id, n.id`, p1);
  // Sin filtro de negocio también salen los turnos en el otro negocio.
  if (!negocioId) {
    const { rows: cruzados } = await db.query(
      `SELECT e.id AS empleado_id, e.nombre, e.color, e.cargo, e.forma_pago, e.valor_pago::float AS valor_pago,
              n.id AS negocio_id, n.nombre AS negocio, COUNT(*)::int AS turnos, MIN(t.fecha) AS desde, MAX(t.fecha) AS hasta,
              json_agg(t.fecha ORDER BY t.fecha) AS fechas
       FROM turnos t JOIN empleados e ON e.id = t.empleado_id JOIN negocios n ON n.id = t.negocio_id
       WHERE e.forma_pago = 'por_turno' AND t.pago_id IS NULL AND t.fecha <= $1 AND t.negocio_id <> e.negocio_id
       GROUP BY e.id, n.id`, [hoy]);
    porTurno.push(...cruzados);
  }
  for (const x of porTurno) {
    lista.push({
      ...x, monto: x.turnos * x.valor_pago, fecha_pago: null, dias: null,
      estado: x.turnos ? 'pendiente' : 'al_dia', periodos_vencidos: 0,
    });
  }

  // Semanal, quincenal o mensual: el primer periodo sin pagar.
  if (!soloPorTurno) {
    const p2 = [];
    if (negocioId) p2.push(negocioId);
    const { rows: fijos } = await db.query(
      `SELECT e.id AS empleado_id, e.nombre, e.color, e.cargo, e.forma_pago, e.valor_pago::float AS valor_pago,
              e.negocio_id, n.nombre AS negocio, e.fecha_inicio,
              (SELECT MAX(p.periodo_hasta) FROM pagos_empleado p WHERE p.empleado_id = e.id AND NOT p.anulado) AS pagado_hasta
       FROM empleados e JOIN negocios n ON n.id = e.negocio_id
       WHERE e.activo AND e.forma_pago <> 'por_turno' ${negocioId ? 'AND e.negocio_id = $1' : ''}`, p2);
    for (const x of fijos) {
      const inicio = x.pagado_hasta ? masDias(x.pagado_hasta, 1) : x.fecha_inicio;
      const [pIni, pFin] = periodoDe(x.forma_pago, inicio);
      // Si entró a mitad de periodo, se paga la parte proporcional.
      const largo = diasEntre(pIni, pFin) + 1;
      const trabajados = diasEntre(inicio, pFin) + 1;
      const monto = Math.round((x.valor_pago * Math.min(trabajados, largo)) / largo);
      let vencidos = 0;
      for (let f = pFin; f < hoy && vencidos < 24; f = periodoDe(x.forma_pago, masDias(f, 1))[1]) vencidos++;
      const { pagado_hasta, fecha_inicio, ...resto } = x;
      lista.push({
        ...resto, desde: inicio, hasta: pFin, monto, turnos: null, fechas: null, fecha_pago: pFin,
        ...estadoDe(pFin, hoy), periodos_vencidos: vencidos,
      });
    }
  }

  const orden = { vencido: 0, hoy: 1, pendiente: 2, proximo: 3, al_dia: 4 };
  lista.sort((a, b) => orden[a.estado] - orden[b.estado] || (a.dias ?? 0) - (b.dias ?? 0) || a.nombre.localeCompare(b.nombre));
  return lista;
}

r.get('/nomina', h(async (req, res) => {
  const esAdmin = req.usuario.rol === 'admin';
  const negocioId = req.query.negocio_id ? negocioPermitido(req, req.query.negocio_id) : (esAdmin ? null : negocioPermitido(req));
  const lista = await calcularNomina(pool, { negocioId, soloPorTurno: !esAdmin });
  const pendientes = lista.filter(x => ['vencido', 'hoy', 'pendiente'].includes(x.estado));
  res.json({
    lista,
    total_pendiente: pendientes.reduce((a, x) => a + x.monto, 0),
    proximos_7_dias: lista.filter(x => x.estado === 'proximo' && x.dias <= 7).reduce((a, x) => a + x.monto, 0),
  });
}));

r.get('/nomina/pagos', h(async (req, res) => {
  const esAdmin = req.usuario.rol === 'admin';
  const params = [];
  let filtro = 'TRUE';
  if (req.query.negocio_id || !esAdmin) {
    params.push(negocioPermitido(req, req.query.negocio_id));
    filtro = 'p.negocio_id = $1';
  }
  if (req.query.empleado_id) { params.push(num(req.query.empleado_id)); filtro += ` AND p.empleado_id = $${params.length}`; }
  const { rows } = await pool.query(
    `SELECT p.id, p.empleado_id, e.nombre, e.color, e.forma_pago, p.negocio_id, n.nombre AS negocio, p.periodo_desde, p.periodo_hasta,
            p.monto::float AS monto, p.fecha_pago, p.turnos, p.notas, p.anulado,
            CASE WHEN p.gasto_caja_id IS NOT NULL THEN 'Caja' ELSE c.nombre END AS medio
     FROM pagos_empleado p JOIN empleados e ON e.id = p.empleado_id
     LEFT JOIN negocios n ON n.id = p.negocio_id LEFT JOIN cuentas_dinero c ON c.id = p.cuenta_id
     WHERE ${filtro} ${esAdmin ? '' : `AND e.forma_pago = 'por_turno'`}
     ORDER BY p.fecha_pago DESC LIMIT 40`, params);
  res.json(rows);
}));

// Pagar: { empleado_id, negocio_id?, monto, cuenta_id | desde_caja, desde?, hasta?, notas?, client_uuid }
r.post('/nomina/pagar', h(async (req, res) => {
  const b = req.body;
  const esAdmin = req.usuario.rol === 'admin';
  const uuid = UUID_RE.test(b.client_uuid || '') ? b.client_uuid : null;
  const monto = num(b.monto, 0);
  if (!(monto > 0)) throw new ErrorNegocio('Escribe cuánto se paga');

  await transaccion(async db => {
    if (uuid) {
      const { rows: [ya] } = await db.query('SELECT id FROM pagos_empleado WHERE client_uuid = $1', [uuid]);
      if (ya) return res.json({ id: ya.id, duplicado: true });
    }
    const { rows: [e] } = await db.query('SELECT * FROM empleados WHERE id = $1 FOR UPDATE', [num(b.empleado_id)]);
    if (!e) throw new ErrorNegocio('Ese empleado no existe', 404);
    const porTurno = e.forma_pago === 'por_turno';
    if (!esAdmin && !porTurno) throw new ErrorNegocio('Ese pago lo hace Yoni', 403);
    if (!esAdmin && !b.desde_caja) throw new ErrorNegocio('Solo puedes pagar con la plata de la caja', 403);
    const negocioId = negocioPermitido(req, porTurno ? (b.negocio_id || e.negocio_id) : e.negocio_id);
    const hoy = hoyColombia();

    let turnoIds = [], desde, hasta, detalle;
    if (porTurno) {
      hasta = esFecha(b.hasta) ? b.hasta : hoy;
      const { rows } = await db.query(
        `SELECT id, fecha FROM turnos WHERE empleado_id = $1 AND negocio_id = $2 AND pago_id IS NULL AND fecha <= $3
         ORDER BY fecha FOR UPDATE`, [e.id, negocioId, hasta]);
      if (!rows.length) throw new ErrorNegocio(`${e.nombre} no tiene turnos por pagar`);
      turnoIds = rows.map(x => x.id);
      desde = rows[0].fecha;
      hasta = rows[rows.length - 1].fecha;
      detalle = `${rows.length} turno${rows.length === 1 ? '' : 's'}`;
    } else {
      if (!esFecha(b.desde) || !esFecha(b.hasta)) throw new ErrorNegocio('Falta el periodo que se paga');
      desde = b.desde; hasta = b.hasta;
      detalle = `${desde.slice(8)}/${desde.slice(5, 7)} al ${hasta.slice(8)}/${hasta.slice(5, 7)}`;
    }
    const descripcion = `Pago ${e.nombre} (${detalle})`.slice(0, 200);
    const { rows: [cat] } = await db.query(`SELECT id FROM categorias_movimiento WHERE nombre = 'Nómina' AND tipo = 'egreso'`);

    let gastoId = null, cuentaId = null;
    if (b.desde_caja) {
      const { rows: [caja] } = await db.query(
        `SELECT id FROM turnos_caja WHERE negocio_id = $1 AND estado = 'abierto'`, [negocioId]);
      if (!caja) throw new ErrorNegocio('La caja no está abierta: no se puede pagar con plata de la caja');
      const { rows: [g] } = await db.query(
        `INSERT INTO gastos_caja (turno_caja_id, monto, descripcion, categoria_id, usuario_id) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [caja.id, monto, descripcion, cat?.id || null, req.usuario.id]);
      gastoId = g.id;
    } else {
      cuentaId = num(b.cuenta_id);
      if (!cuentaId) throw new ErrorNegocio('Elige con qué cuenta pagas');
    }

    const { rows: [pago] } = await db.query(
      `INSERT INTO pagos_empleado (empleado_id, negocio_id, periodo_desde, periodo_hasta, monto, notas, gasto_caja_id, cuenta_id, turnos, usuario_id, client_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [e.id, negocioId, desde, hasta, monto, texto(b.notas, 300), gastoId, cuentaId, porTurno ? turnoIds.length : null, req.usuario.id, uuid]);
    if (gastoId) await db.query('UPDATE gastos_caja SET pago_empleado_id = $2 WHERE id = $1', [gastoId, pago.id]);
    if (cuentaId) {
      await db.query(
        `INSERT INTO movimientos (tipo, monto, cuenta_id, negocio_id, categoria_id, descripcion, pago_empleado_id, usuario_id)
         VALUES ('egreso', $1, $2, $3, $4, $5, $6, $7)`,
        [monto, cuentaId, negocioId, cat?.id || null, descripcion, pago.id, req.usuario.id]);
    }
    if (turnoIds.length) await db.query('UPDATE turnos SET pago_id = $2 WHERE id = ANY($1::int[])', [turnoIds, pago.id]);
    res.status(201).json({ id: pago.id, turnos: turnoIds.length || null });
  });
}));

// Deshacer un pago (Yoni): anula el movimiento o el gasto de caja y los
// turnos vuelven a quedar por pagar.
r.post('/nomina/pagos/:id/anular', requiereRol('admin'), h(async (req, res) => {
  await transaccion(async db => {
    const { rows: [p] } = await db.query('SELECT * FROM pagos_empleado WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!p) throw new ErrorNegocio('No existe', 404);
    if (p.anulado) return res.json({ ok: true });
    if (p.gasto_caja_id) {
      const { rows: [g] } = await db.query(
        `SELECT tc.estado FROM gastos_caja g JOIN turnos_caja tc ON tc.id = g.turno_caja_id WHERE g.id = $1`, [p.gasto_caja_id]);
      if (g?.estado !== 'abierto') throw new ErrorNegocio('Ese pago salió de una caja ya cerrada: corrígelo en Finanzas');
      await db.query('UPDATE gastos_caja SET anulado = true WHERE id = $1', [p.gasto_caja_id]);
    }
    await db.query('UPDATE movimientos SET anulado = true WHERE pago_empleado_id = $1', [p.id]);
    await db.query('UPDATE turnos SET pago_id = NULL WHERE pago_id = $1', [p.id]);
    await db.query('UPDATE pagos_empleado SET anulado = true WHERE id = $1', [p.id]);
    res.json({ ok: true });
  });
}));

module.exports = r;
module.exports.calcularNomina = calcularNomina;
