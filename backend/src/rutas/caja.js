// Caja del día: apertura con base, cuentas por mesa, gastos de caja,
// y cierre, que se registra solo en Finanzas.
//
// Todas las escrituras aceptan client_uuid para poder hacerse sin señal: la
// cuenta y sus platos se pueden referenciar por id o por client_uuid (el
// celular aún no conoce el id cuando trabaja sin conexión).
const express = require('express');
const crypto = require('crypto');
const { pool, transaccion } = require('../db');
const { datosDomicilio, costoEnvio, agregarEnvio } = require('../helpers/domicilio');
const { autenticar, requiereRol, puedeVerNegocio } = require('../middleware/auth');
const { avisar } = require('../helpers/notificaciones');
const { clienteParaFiar } = require('../helpers/clientes');
const { armarLinea, ErrorLinea, nuevaComanda, bebidasDeHoy, etiquetaBebidas } = require('../helpers/platos');
const { cuadrarExtras, limpiarAdicionales, recortarBebidas, NOMBRES_EXTRA } = require('../helpers/bebidaExtra');
const { cicloDe, textoDia, textoHoy, secoTrae } = require('./dia');
const { lunesDe } = require('../helpers/fechas');

const r = express.Router();
r.use(autenticar);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const METODOS = ['efectivo', 'tarjeta', 'transferencia'];
// Fiado: es venta, pero la plata no ha entrado (queda en la cuenta del cliente).
const METODOS_COBRO = [...METODOS, 'fiado'];

class ErrorNegocio extends Error {
  constructor(msg, estado = 400) { super(msg); this.estado = estado; }
}

// Envuelve un handler: los ErrorNegocio se responden con su mensaje.
const h = fn => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e instanceof ErrorNegocio) return res.status(e.estado).json({ error: e.message });
    if (e instanceof ErrorLinea) return res.status(400).json({ error: e.message });
    throw e;
  }
};

function negocioPermitido(req) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  if (!id) throw new ErrorNegocio('Elige el negocio');
  if (!puedeVerNegocio(req.usuario, id)) throw new ErrorNegocio('No tienes acceso a este negocio', 403);
  return id;
}

async function turnoAbierto(db, negocioId) {
  const { rows } = await db.query(`SELECT * FROM turnos_caja WHERE negocio_id = $1 AND estado = 'abierto'`, [negocioId]);
  return rows[0] || null;
}

// Busca la cuenta por id o por client_uuid y valida el acceso.
async function buscarCuenta(db, req, ref, { bloquear = false } = {}) {
  const porUuid = UUID_RE.test(ref);
  if (!porUuid && !/^\d+$/.test(ref)) throw new ErrorNegocio('Cuenta inválida');
  const { rows } = await db.query(
    `SELECT * FROM cuentas_mesa WHERE ${porUuid ? 'client_uuid' : 'id'} = $1 ${bloquear ? 'FOR UPDATE' : ''}`, [ref]
  );
  const cuenta = rows[0];
  if (!cuenta) throw new ErrorNegocio('La cuenta no existe', 404);
  if (!puedeVerNegocio(req.usuario, cuenta.negocio_id)) throw new ErrorNegocio('No tienes acceso a esta cuenta', 403);
  return cuenta;
}

async function totalCuenta(db, cuentaId) {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(precio * cantidad), 0)::float AS total FROM cuenta_items WHERE cuenta_id = $1 AND estado NOT IN ('anulado', 'por_confirmar')`,
    [cuentaId]
  );
  return rows[0].total;
}

// Todo lo que pasó en un turno: ventas por método, transferencias por
// cuenta, gastos y efectivo que debería haber en la caja.
async function resumenTurno(db, turno) {
  // En secuencia: dentro de una transacción todas usan el mismo cliente.
  const consultas = [
    [
      `SELECT p.metodo, SUM(p.monto)::float AS total, COUNT(DISTINCT p.cuenta_id)::int AS cuentas
       FROM cuenta_pagos p JOIN cuentas_mesa c ON c.id = p.cuenta_id
       WHERE c.turno_caja_id = $1 AND c.estado = 'pagada' GROUP BY p.metodo`, [turno.id]],
    [
      `SELECT p.cuenta_dinero_id, SUM(p.monto)::float AS total
       FROM cuenta_pagos p JOIN cuentas_mesa c ON c.id = p.cuenta_id
       WHERE c.turno_caja_id = $1 AND c.estado = 'pagada' AND p.metodo = 'transferencia'
       GROUP BY p.cuenta_dinero_id`, [turno.id]],
    [
      `SELECT COALESCE(SUM(monto), 0)::float AS total, COUNT(*)::int AS cantidad
       FROM gastos_caja WHERE turno_caja_id = $1 AND NOT anulado`, [turno.id]],
    [
      `SELECT COUNT(*)::int AS cantidad,
              COALESCE(SUM((SELECT SUM(i.precio * i.cantidad) FROM cuenta_items i WHERE i.cuenta_id = c.id AND i.estado NOT IN ('anulado', 'por_confirmar'))), 0)::float AS total
       FROM cuentas_mesa c WHERE c.turno_caja_id = $1 AND c.estado = 'abierta'`, [turno.id]],
    [
      `SELECT i.nombre, SUM(i.cantidad)::int AS cantidad, SUM(i.precio * i.cantidad)::float AS total
       FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id
       WHERE c.turno_caja_id = $1 AND c.estado = 'pagada' AND i.estado NOT IN ('anulado', 'por_confirmar')
       GROUP BY i.nombre ORDER BY cantidad DESC LIMIT 5`, [turno.id]],
    [
      `SELECT propina_metodo AS metodo, propina_cuenta_dinero_id AS cuenta_dinero_id, SUM(propina)::float AS total, COUNT(*)::int AS cuentas
       FROM cuentas_mesa WHERE turno_caja_id = $1 AND estado = 'pagada' AND propina > 0
       GROUP BY propina_metodo, propina_cuenta_dinero_id`, [turno.id]],
    [
      `SELECT c.nombre AS cliente, a.metodo, a.cuenta_dinero_id, a.monto::float AS monto
       FROM cliente_movimientos a JOIN clientes c ON c.id = a.cliente_id
       WHERE a.turno_caja_id = $1 AND a.tipo = 'abono' AND NOT a.anulado ORDER BY a.id`, [turno.id]],
  ];
  const res = [];
  for (const [sql, params] of consultas) res.push(await db.query(sql, params));
  const [pagos, transf, gastos, abiertas, platos, props, abon] = res;
  // Abonos de clientes: entran a la caja de hoy, pero no son ventas de hoy.
  const abonado = m => abon.rows.filter(a => !m || a.metodo === m).reduce((t, a) => t + a.monto, 0);
  const abonos = { total: abonado(), efectivo: abonado('efectivo'), tarjeta: abonado('tarjeta'), transferencia: abonado('transferencia'), lista: abon.rows };
  const propinas = {
    total: props.rows.reduce((a, p) => a + p.total, 0),
    cuentas: props.rows.reduce((a, p) => a + p.cuentas, 0),
    efectivo: props.rows.filter(p => p.metodo === 'efectivo').reduce((a, p) => a + p.total, 0),
    tarjeta: props.rows.filter(p => p.metodo === 'tarjeta').reduce((a, p) => a + p.total, 0),
    transferencias: props.rows.filter(p => p.metodo === 'transferencia').map(p => ({ cuenta_dinero_id: p.cuenta_dinero_id, total: p.total })),
  };
  const porMetodo = Object.fromEntries(METODOS_COBRO.map(m => [m, 0]));
  let cuentasPagadas = 0;
  for (const p of pagos.rows) porMetodo[p.metodo] = p.total;
  const { rows: [cp] } = await db.query(
    `SELECT COUNT(*)::int AS n, COALESCE(SUM(descuento), 0)::float AS descuentos
     FROM cuentas_mesa WHERE turno_caja_id = $1 AND estado = 'pagada'`, [turno.id]);
  cuentasPagadas = cp.n;
  const base = Number(turno.base_inicial);
  const ventas = porMetodo.efectivo + porMetodo.tarjeta + porMetodo.transferencia + porMetodo.fiado;
  return {
    base,
    ventas_total: ventas,
    por_metodo: porMetodo,
    transferencias_por_cuenta: transf.rows,
    gastos_total: gastos.rows[0].total,
    gastos_cantidad: gastos.rows[0].cantidad,
    abonos,
    efectivo_esperado: base + porMetodo.efectivo + abonos.efectivo - gastos.rows[0].total,
    cuentas_pagadas: cuentasPagadas,
    descuentos: cp.descuentos,
    ticket_promedio: cuentasPagadas ? Math.round(ventas / cuentasPagadas) : 0,
    cuentas_abiertas: abiertas.rows[0].cantidad,
    cuentas_abiertas_total: abiertas.rows[0].total,
    platos_top: platos.rows,
    propinas,
  };
}

async function cuentasAbiertas(db, turnoId) {
  const { rows } = await db.query(
    `SELECT c.id, c.client_uuid, c.mesa_id, c.nombre, c.abierta_en, c.descuento::float AS descuento,
            c.reserva_id, c.anticipo::float AS anticipo, c.consumo_minimo::float AS consumo_minimo,
            c.mesas_unidas, c.tipo, c.telefono, c.direccion, c.pago_previsto, c.enviado_en, c.origen,
            c.barrio, c.referencia, c.paga_con::float AS paga_con, c.para_cuando, c.notas_domicilio, c.entrega, c.para_llevar, c.bebidas_llevadas,
            (SELECT u.nombre FROM usuarios u WHERE u.id = c.usuario_id) AS abierta_por,
            (SELECT u.nombre FROM comandas k2 JOIN usuarios u ON u.id = k2.usuario_id WHERE k2.cuenta_id = c.id ORDER BY k2.id DESC LIMIT 1) AS ultimo_por,
            (SELECT COUNT(*) FROM cuenta_items x WHERE x.cuenta_id = c.id AND x.estado = 'por_confirmar')::int AS por_confirmar,
            COALESCE(json_agg(json_build_object(
              'id', i.id, 'client_uuid', i.client_uuid, 'menu_item_id', i.menu_item_id, 'nombre', i.nombre,
              'precio', i.precio::float, 'cantidad', i.cantidad, 'notas', i.notas, 'creado_en', i.creado_en,
              'estado', i.estado, 'opciones', i.opciones, 'puesto', i.puesto, 'presentacion_id', i.presentacion_id,
              'comanda', COALESCE((SELECT kr.numero FROM comandas kr WHERE kr.id = k.adicional_de), k.numero), 'listo_en', i.listo_en, 'entregado_en', i.entregado_en, 'destino', COALESCE(mc.destino, 'cocina'),
              'cambiado_en', i.cambiado_en, 'cambio', i.cambio, 'enviado_en', k.creado_en, 'adicional', k.adicional_de IS NOT NULL,
              'origen', i.origen, 'trae_bebida', COALESCE(mi.incluye_bebida, false)
            ) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
     FROM cuentas_mesa c
     LEFT JOIN cuenta_items i ON i.cuenta_id = c.id AND i.estado NOT IN ('anulado', 'por_confirmar')
     LEFT JOIN comandas k ON k.id = i.comanda_id
     LEFT JOIN menu_items mi ON mi.id = i.menu_item_id
     LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
     WHERE c.turno_caja_id = $1 AND c.estado = 'abierta'
     GROUP BY c.id ORDER BY c.abierta_en`, [turnoId]
  );
  return rows;
}

// ---------- quién está en cada cuenta ----------
// Cuando varios meseros atienden, cada celular avisa cada pocos segundos qué
// cuenta tiene abierta y si está anotando algo sin enviar. Así todos ven que
// esa mesa ya la están atendiendo y no se toma el pedido dos veces.
// Vive en memoria: si el servidor se reinicia, se vuelve a llenar sola.
const presencia = new Map(); // cuenta_id → Map(usuario_id → { nombre, anotando, en })
const VIGENCIA = 30000;
function quienesEstan(cuentaId) {
  const m = presencia.get(cuentaId);
  if (!m) return [];
  const ahora = Date.now();
  for (const [u, p] of m) if (ahora - p.en > VIGENCIA) m.delete(u);
  if (!m.size) presencia.delete(cuentaId);
  return [...m.entries()].map(([usuario_id, p]) => ({ usuario_id, nombre: p.nombre, anotando: p.anotando }));
}

// El día del negocio va de 6 a. m. a 6 a. m. (la discoteca cierra de madrugada).
const diaNegocio = (f = Date.now()) => new Date(new Date(f).getTime() - 11 * 3600000).toISOString().slice(0, 10);
// Cuánto entrega el encargado se muestra desde las 5 p. m. y hasta la madrugada.
// Una caja que quedó abierta de un día anterior se puede cerrar a cualquier hora.
const HORA_ENTREGA = 17;
function yaSeEntrega(turno) {
  const hora = new Date(Date.now() - 5 * 3600000).getUTCHours();
  return hora >= HORA_ENTREGA || hora < 6 || diaNegocio(turno.abierto_en) < diaNegocio();
}

// Lo que debió quedar en la caja en el cierre anterior a un turno (o en el último).
async function loQueQuedo(db, negocioId, turnoId = null) {
  const { rows } = await db.query(
    `SELECT COALESCE(base_que_queda, base_inicial)::float AS quedo FROM turnos_caja
     WHERE negocio_id = $1 AND estado <> 'abierto' AND NOT descartado AND id IS DISTINCT FROM $2 ORDER BY cerrado_en DESC NULLS LAST LIMIT 1`, [negocioId, turnoId]);
  return rows[0]?.quedo ?? null;
}

// ---------- estado de la caja ----------
r.get('/estado', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const turno = await turnoAbierto(pool, negocioId);
  if (!turno) {
    // Sugerir como base la que quedó en el último cierre.
    const { rows: [n] } = await pool.query('SELECT base_caja_sugerida::float AS sugerida FROM negocios WHERE id = $1', [negocioId]);
    const quedo = await loQueQuedo(pool, negocioId);
    return res.json({ turno: null, base_sugerida: quedo ?? n?.sugerida ?? 0, quedo });
  }
  const [resumen, cuentas, gastos] = await Promise.all([
    resumenTurno(pool, turno),
    cuentasAbiertas(pool, turno.id),
    pool.query(
      `SELECT g.id, g.client_uuid, g.monto::float AS monto, g.descripcion, g.creado_en, u.nombre AS usuario
       FROM gastos_caja g LEFT JOIN usuarios u ON u.id = g.usuario_id
       WHERE g.turno_caja_id = $1 AND NOT g.anulado ORDER BY g.creado_en DESC`, [turno.id]),
  ]);
  const { rows: llamados } = await pool.query(
    `SELECT id, mesa_id, motivo, creado_en FROM llamados WHERE negocio_id = $1 AND atendido_en IS NULL ORDER BY creado_en`, [negocioId]);
  const { rows: [evento] } = await pool.query(
    `SELECT id, nombre, cobra_cover, cover::float AS cover FROM eventos
     WHERE negocio_id = $1 AND activo AND fecha = (now() AT TIME ZONE 'America/Bogota' - interval '6 hours')::date
     ORDER BY id LIMIT 1`, [negocioId]);
  const { rows: [n] } = await pool.query('SELECT precio_bebida_extra::float AS precio, precio_jarra_extra::float AS jarra FROM negocios WHERE id = $1', [negocioId]);
  for (const c of cuentas.rows || cuentas) c.atienden = quienesEstan(c.id);
  // El mesero no ve plata del turno (ventas, efectivo, gastos). El encargado
  // tampoco ve ventas ni transferencias: solo cuánto efectivo debería tener en la
  // caja y, desde las 5 p. m., cuánto entrega.
  const deMesero = req.usuario.rol === 'mesero';
  const platos_top = resumen.platos_top.map(({ nombre, cantidad }) => ({ nombre, cantidad }));
  const visible = req.usuario.rol === 'admin' ? resumen
    : deMesero ? { platos_top, cuentas_abiertas: resumen.cuentas_abiertas }
      : {
        platos_top, cuentas_abiertas: resumen.cuentas_abiertas, cuentas_abiertas_total: resumen.cuentas_abiertas_total,
        base: resumen.base, en_caja: resumen.efectivo_esperado, a_entregar: yaSeEntrega(turno) ? resumen.efectivo_esperado - resumen.base : null,
        gastos_total: resumen.gastos_total, gastos_cantidad: resumen.gastos_cantidad,
        propinas: { efectivo: resumen.propinas.efectivo },
      };
  res.json({
    turno: {
      id: turno.id, abierto_en: turno.abierto_en, base_inicial: Number(turno.base_inicial),
      ...(req.usuario.rol === 'admin' ? { quedo: await loQueQuedo(pool, negocioId, turno.id) } : {}),
    },
    resumen: visible,
    precio_bebida_extra: n.precio, precio_jarra_extra: n.jarra,
    cuentas, gastos: deMesero ? [] : gastos.rows, evento: evento || null, llamados,
  });
}));

r.post('/abrir', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const base = Number(req.body.base_inicial);
  if (!(base >= 0)) throw new ErrorNegocio('Escribe la base');
  const uuid = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  if (uuid) {
    const { rows } = await pool.query('SELECT id FROM turnos_caja WHERE client_uuid = $1', [uuid]);
    if (rows[0]) return res.json({ id: rows[0].id });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO turnos_caja (negocio_id, base_inicial, abierto_por, client_uuid, abierto_en)
       VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now())) RETURNING id`,
      [negocioId, base, req.usuario.id, uuid, req.body.fecha || null]
    );
    res.status(201).json(rows[0]);
    // Yoni se entera si en la mañana no encontraron lo que quedó.
    const quedo = await loQueQuedo(pool, negocioId, rows[0].id);
    const dif = quedo === null ? 0 : Math.round(base - quedo);
    if (dif && req.usuario.rol !== 'admin') {
      const { rows: [neg] } = await pool.query('SELECT nombre FROM negocios WHERE id = $1', [negocioId]);
      const plata = n => '$' + Math.round(n).toLocaleString('es-CO');
      avisar({ admins: true }, {
        titulo: `${neg.nombre}: abrieron con ${plata(Math.abs(dif))} ${dif < 0 ? 'menos' : 'más'}`,
        cuerpo: `En el último cierre quedaron ${plata(quedo)} y ${req.usuario.nombre} encontró ${plata(base)}`,
        url: '/caja', etiqueta: `apertura-${rows[0].id}`,
      });
    }
  } catch (e) {
    if (e.code === '23505') throw new ErrorNegocio('La caja ya está abierta. Si es la de ayer, ciérrala primero.', 409);
    throw e;
  }
}));

// La base quedó mal escrita al abrir: se corrige sin cerrar la caja.
r.post('/base', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const base = req.body.base_inicial == null ? NaN : Number(req.body.base_inicial);
  if (!(base >= 0)) throw new ErrorNegocio('Escribe la base');
  const antes = await turnoAbierto(pool, negocioId);
  if (!antes) throw new ErrorNegocio('Primero abre la caja');
  // Un cambio guardado sin señal no toca la caja de otro día.
  if (/^\d+$/.test(String(req.body.turno_id || '')) && Number(req.body.turno_id) !== antes.id) return res.json({ ok: true });
  await pool.query(`UPDATE turnos_caja SET base_inicial = $2 WHERE id = $1 AND estado = 'abierto'`, [antes.id, base]);
  res.json({ ok: true });
  if (req.usuario.rol !== 'admin' && Math.round(base) !== Math.round(Number(antes.base_inicial))) {
    const { rows: [neg] } = await pool.query('SELECT nombre FROM negocios WHERE id = $1', [negocioId]);
    const plata = n => '$' + Math.round(n).toLocaleString('es-CO');
    avisar({ admins: true }, {
      titulo: `${neg.nombre}: corrigieron la base`, cuerpo: `${req.usuario.nombre} la cambió de ${plata(antes.base_inicial)} a ${plata(base)}`,
      url: '/caja', etiqueta: `base-${antes.id}`,
    });
  }
}));

// ---------- gastos de caja ----------
r.post('/gastos', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const monto = Number(req.body.monto);
  if (!(monto > 0)) throw new ErrorNegocio('Escribe el monto');
  if (!req.body.descripcion?.trim()) throw new ErrorNegocio('Escribe en qué se gastó');
  const turno = await turnoAbierto(pool, negocioId);
  if (!turno) throw new ErrorNegocio('Primero abre la caja');
  const { rows } = await pool.query(
    `INSERT INTO gastos_caja (turno_caja_id, monto, descripcion, categoria_id, usuario_id, client_uuid)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (client_uuid) DO NOTHING RETURNING id`,
    [turno.id, monto, req.body.descripcion.trim().slice(0, 200), req.body.categoria_id || null,
     req.usuario.id, UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null]
  );
  res.status(rows[0] ? 201 : 200).json(rows[0] || { duplicado: true });
}));

r.patch('/gastos/:id/anular', h(async (req, res) => {
  const { rows } = await pool.query(
    `UPDATE gastos_caja g SET anulado = true FROM turnos_caja t
     WHERE g.id = $1 AND t.id = g.turno_caja_id AND t.estado = 'abierto' RETURNING t.negocio_id`, [req.params.id]);
  if (!rows[0]) throw new ErrorNegocio('No se puede anular: no existe o la caja ya se cerró', 404);
  if (!puedeVerNegocio(req.usuario, rows[0].negocio_id)) throw new ErrorNegocio('Sin acceso', 403);
  res.json({ ok: true });
}));

// ---------- cuentas por mesa ----------
r.post('/cuentas', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const turno = await turnoAbierto(pool, negocioId);
  if (!turno) throw new ErrorNegocio('Primero abre la caja');
  const { mesa_id, nombre } = req.body;
  const uuid = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  const domicilio = req.body.tipo === 'domicilio';
  const dom = domicilio ? datosDomicilio(req.body) : {};
  if (domicilio && !dom.nombre && !dom.telefono) throw new ErrorNegocio('Escribe el nombre o el teléfono');
  if (mesa_id && !domicilio) {
    // Una mesa no puede tener dos cuentas abiertas a la vez (ni estar juntada a otra).
    const { rows } = await pool.query(
      `SELECT c.id, c.client_uuid, u.nombre FROM cuentas_mesa c LEFT JOIN usuarios u ON u.id = c.usuario_id
       WHERE (c.mesa_id = $1 OR $1 = ANY(c.mesas_unidas)) AND c.estado = 'abierta'`, [mesa_id]);
    if (rows[0] && rows[0].client_uuid !== uuid) throw new ErrorNegocio(`Esa mesa ya la está atendiendo ${rows[0].nombre || 'otra persona'}`, 409);
  }
  const texto = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
  const { rows } = await pool.query(
    `INSERT INTO cuentas_mesa (negocio_id, turno_caja_id, mesa_id, nombre, usuario_id, client_uuid, tipo, telefono, direccion, pago_previsto, origen,
       barrio, referencia, paga_con, para_cuando, notas_domicilio, entrega, para_llevar)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, COALESCE($17, 'domicilio'), $18) ON CONFLICT (client_uuid) DO NOTHING RETURNING id, client_uuid`,
    [negocioId, turno.id, domicilio ? null : mesa_id || null, texto(nombre, 60), req.usuario.id, uuid,
     domicilio ? 'domicilio' : mesa_id ? 'mesa' : 'barra', domicilio ? dom.telefono : null,
     domicilio ? dom.direccion : null, domicilio ? dom.pago_previsto : null,
     domicilio ? 'whatsapp' : null,
     dom.barrio ?? null, dom.referencia ?? null, dom.paga_con ?? null, (domicilio ? dom.para_cuando : req.body.para_llevar === true ? texto(req.body.para_cuando, 30) : null) ?? null, dom.notas_domicilio ?? null, dom.entrega ?? null,
     !domicilio && req.body.para_llevar === true]
  );
  if (rows[0]) {
    if (domicilio && dom.entrega === 'domicilio' && req.body.cobrar_envio !== false) await agregarEnvio(pool, rows[0].id, await costoEnvio(pool, negocioId));
    if (mesa_id && !domicilio) await pool.query('UPDATE mesas SET por_limpiar = false WHERE id = $1', [mesa_id]);
    return res.status(201).json(rows[0]);
  }
  const ex = await pool.query('SELECT id, client_uuid FROM cuentas_mesa WHERE client_uuid = $1', [uuid]);
  res.json(ex.rows[0]);
}));

r.post('/cuentas/:ref/items', h(async (req, res) => {
  const cuenta = await buscarCuenta(pool, req, req.params.ref);
  if (cuenta.estado !== 'abierta') throw new ErrorNegocio('La cuenta ya está cerrada');
  let cantidad = Math.max(1, Math.floor(Number(req.body.cantidad) || 1));
  let plato, eventoId = null;
  if (req.body.cover_evento_id) {
    // Cover de la noche: el precio sale del evento.
    const { rows: [ev] } = await pool.query(
      'SELECT id, nombre, cover FROM eventos WHERE id = $1 AND negocio_id = $2 AND cobra_cover AND cover > 0',
      [req.body.cover_evento_id, cuenta.negocio_id]);
    if (!ev) throw new ErrorNegocio('Ese evento no cobra cover');
    plato = { id: null, nombre: `Cover · ${ev.nombre}`.slice(0, 100), precio: ev.cover };
    eventoId = ev.id;
  } else if (req.body.ajuste_minimo) {
    // Lo que falta para llegar al consumo mínimo de la reserva.
    const falta = Number(cuenta.consumo_minimo) - await totalCuenta(pool, cuenta.id);
    if (!(falta > 0)) throw new ErrorNegocio('Ya se cumplió el consumo mínimo');
    plato = { id: null, nombre: 'Consumo mínimo (diferencia)', precio: falta };
    cantidad = 1;
  } else {
    const l = await armarLinea(pool, cuenta.negocio_id, req.body);
    plato = { id: l.menu_item_id, nombre: l.nombre, precio: l.precio, presentacion_id: l.presentacion_id, opciones: l.opciones, puesto: l.puesto };
  }
  const { rows } = await pool.query(
    `INSERT INTO cuenta_items (cuenta_id, menu_item_id, nombre, precio, cantidad, notas, client_uuid, evento_id, presentacion_id, opciones, puesto)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (client_uuid) DO NOTHING RETURNING id`,
    [cuenta.id, plato.id, plato.nombre, plato.precio, cantidad, req.body.notas?.trim()?.slice(0, 200) || null,
     UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null, eventoId,
     plato.presentacion_id || null, plato.opciones ? JSON.stringify(plato.opciones) : null, plato.puesto || null]
  );
  await transaccion(db => cuadrarExtras(db, cuenta.id));
  res.status(rows[0] ? 201 : 200).json(rows[0] || { duplicado: true });
}));

// Cómo iba un plato, en corto, para que la cocina vea qué cambió.
const resumenLinea = i => {
  const op = i.opciones || {};
  return [`${i.cantidad}× ${i.nombre}`, op.presentacion, ...(op.elegidas || []).map(e => e.nombre.toLowerCase()), ...(op.sin || []).map(x => `sin ${x.toLowerCase()}`),
    ...(op.extras || []).map(e => `+ ${e.nombre.toLowerCase()}`), op.bebida && `🥤 ${op.bebida.toLowerCase()}`,
    op.llevar && 'para llevar', i.notas].filter(Boolean).join(', ').slice(0, 190);
};

// Política: lo que ya se envió a la cocina se puede cambiar o quitar solo en
// los primeros 10 minutos. Después, solo Yoni (admin). La bebida no cuenta.
const MINUTOS_CAMBIO = 10;

// Cambiar un plato ya pedido (el cliente cambió de opinión). Lo puede hacer
// cualquiera del personal mientras la cuenta esté abierta y no pase ese tiempo:
//  - { cantidad }: más o menos (0 = quitarlo).
//  - { linea: { menu_item_id?, presentacion_id, sin, extras, adiciones, bebida, notas, puesto?, llevar? }, cantidad? }:
//    cómo va el plato, para quién, o cambiarlo por otro plato del menú.
// Si ya estaba en la cocina, la cocina lo ve marcado CAMBIÓ con lo que era
// antes (y suena); si se quita, lo ve tachado un rato.
// :ref = id o client_uuid del plato.
r.patch('/items/:ref', h(async (req, res) => {
  const porUuid = UUID_RE.test(req.params.ref);
  const { rows: [item] } = await pool.query(
    `SELECT i.id, i.menu_item_id, i.nombre, i.cantidad, i.opciones, i.notas, i.estado AS estado_item, i.puesto, i.comanda_id, i.cuenta_id, mi.incluye_bebida,
            c.negocio_id, c.estado,
            COALESCE(mc.destino, 'cocina') = 'cocina' AND k.creado_en < now() - make_interval(mins => ${MINUTOS_CAMBIO}) AS vencido
     FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id
     LEFT JOIN comandas k ON k.id = i.comanda_id
     LEFT JOIN menu_items mi ON mi.id = i.menu_item_id LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
     WHERE i.${porUuid ? 'client_uuid' : 'id'} = $1`, [req.params.ref]);
  if (!item) throw new ErrorNegocio('Ese plato ya no está en la cuenta', 404);
  if (!puedeVerNegocio(req.usuario, item.negocio_id)) throw new ErrorNegocio('Sin acceso', 403);
  if (item.estado !== 'abierta') throw new ErrorNegocio('La cuenta ya está cerrada');
  if (!item.menu_item_id && NOMBRES_EXTRA.includes(item.nombre)) throw new ErrorNegocio('Las bebidas extra salen solas de las bebidas anotadas: quita la bebida que sobra');
  const enCocina = ['pendiente', 'listo'].includes(item.estado_item);
  const responder = async datos => { await transaccion(db => cuadrarExtras(db, item.cuenta_id)); res.json(datos); };
  const antes = `Antes: ${resumenLinea(item)}`;

  // Cobrar o no una bebida adicional (la cocina no se entera).
  if ('adicionales' in req.body && !('bebida' in req.body) && !req.body.linea) {
    const { adicionales: _, ...resto } = item.opciones || {};
    const adicionales = limpiarAdicionales(req.body.adicionales);
    await pool.query('UPDATE cuenta_items SET opciones = $2 WHERE id = $1', [item.id, JSON.stringify({ ...resto, ...(adicionales ? { adicionales } : {}) })]);
    return responder({ ok: true });
  }
  // Solo la bebida (el mesero la anota al final, aunque el plato ya
  // haya salido). Si el plato sigue en la cocina, la ve como cambio.
  if ('bebida' in req.body && !req.body.linea) {
    if (!item.menu_item_id || item.estado_item === 'anulado') throw new ErrorNegocio('A ese no se le puede poner bebida');
    const bebida = etiquetaBebidas(req.body.bebida, await bebidasDeHoy(pool, item.negocio_id));
    if (bebida === undefined) throw new ErrorNegocio('Esa bebida no está en las de hoy');
    const { bebida: _, adicionales: habia, ...resto } = item.opciones || {};
    const adicionales = 'adicionales' in req.body ? limpiarAdicionales(req.body.adicionales) : habia;
    const opciones = bebida ? { ...resto, bebida, ...(adicionales ? { adicionales } : {}) } : resto;
    await pool.query(
      `UPDATE cuenta_items SET opciones = $2,
         cambiado_en = CASE WHEN $3 THEN now() ELSE cambiado_en END,
         cambio = CASE WHEN $3 THEN $4 ELSE cambio END
       WHERE id = $1`,
      [item.id, Object.keys(opciones).length ? JSON.stringify(opciones) : null, enCocina, `🥤 Bebida: ${bebida || 'ninguna'}`.slice(0, 190)]);
    return responder({ ok: true, bebida });
  }

  // Pasado el tiempo, el encargado todavía puede quitar (todo o unidades), no cambiar ni sumar.
  const quita = !req.body.linea && Number(req.body.cantidad) >= 0 && Number(req.body.cantidad) < item.cantidad;
  if (item.vencido && item.estado_item !== 'anulado' && req.usuario.rol !== 'admin' && !(req.usuario.rol === 'encargado' && quita)) {
    throw new ErrorNegocio(`Ese plato se envió a la cocina hace más de ${MINUTOS_CAMBIO} minutos y ya no se puede cambiar. ${req.usuario.rol === 'encargado' ? 'Puedes quitarlo' : 'Un encargado puede quitarlo'}; si quieren algo más, agrégalo desde Platos.`);
  }
  if (req.body.linea && typeof req.body.linea === 'object') {
    if (!item.menu_item_id) throw new ErrorNegocio('Ese cobro no se puede cambiar');
    if (item.estado_item === 'anulado') throw new ErrorNegocio('Ese plato ya se quitó');
    if (item.estado_item === 'entregado') throw new ErrorNegocio('Ese plato ya se entregó: quítalo y pide el nuevo');
    const pedido = req.body.linea;
    const puesto = 'puesto' in pedido ? pedido.puesto : item.puesto;
    const l = await armarLinea(pool, item.negocio_id, {
      ...pedido, menu_item_id: Number(pedido.menu_item_id) || item.menu_item_id, puesto,
      cantidad: Math.floor(Number(req.body.cantidad)) || item.cantidad,
    });
    if (item.opciones?.adicionales && l.opciones?.bebida) l.opciones.adicionales = item.opciones.adicionales;
    // Si ya estaba listo y cambió, vuelve a la cocina.
    await pool.query(
      `UPDATE cuenta_items SET menu_item_id = $2, nombre = $3, precio = $4, presentacion_id = $5, opciones = $6, notas = $7,
         cantidad = $8, puesto = $9,
         estado = CASE WHEN estado = 'listo' THEN 'pendiente' ELSE estado END,
         listo_en = CASE WHEN estado = 'listo' THEN NULL ELSE listo_en END,
         cambiado_en = CASE WHEN $10 THEN now() ELSE cambiado_en END,
         cambio = CASE WHEN $10 THEN $11 ELSE cambio END
       WHERE id = $1`,
      [item.id, l.menu_item_id, l.nombre, l.precio, l.presentacion_id, l.opciones ? JSON.stringify(l.opciones) : null, l.notas,
       l.cantidad, l.puesto, enCocina || !!item.comanda_id && item.estado_item !== 'entregado', antes]);
    return responder({ ok: true, precio: l.precio });
  }
  const cantidad = Math.floor(Number(req.body.cantidad));
  if (!(cantidad >= 0)) throw new ErrorNegocio('Cantidad inválida');
  if (cantidad === 0) {
    await pool.query(
      `UPDATE cuenta_items SET estado = 'anulado', anulado_en = CASE WHEN estado IN ('pendiente', 'listo') THEN now() END WHERE id = $1`, [item.id]);
  } else if (cantidad !== item.cantidad) {
    const { bebida, ...resto } = item.opciones || {};
    const queda = item.incluye_bebida && bebida ? recortarBebidas(bebida, item.cantidad, cantidad) : bebida;
    const opciones = queda ? { ...resto, bebida: queda } : resto;
    // Si piden más de algo que ya estaba listo, lo nuevo hay que prepararlo.
    await pool.query(
      `UPDATE cuenta_items SET cantidad = $2, opciones = $5,
         estado = CASE WHEN estado = 'listo' AND $2 > cantidad THEN 'pendiente' ELSE estado END,
         listo_en = CASE WHEN estado = 'listo' AND $2 > cantidad THEN NULL ELSE listo_en END,
         cambiado_en = CASE WHEN $3 THEN now() ELSE cambiado_en END,
         cambio = CASE WHEN $3 THEN $4 ELSE cambio END
       WHERE id = $1`, [item.id, cantidad, enCocina, antes, Object.keys(opciones).length ? JSON.stringify(opciones) : null]);
  }
  await responder({ ok: true });
}));

// Enviar a la cocina lo que el mesero anotó: una comanda con su número y
// sus platos. items = [{ menu_item_id, presentacion_id?, sin?, extras?, cantidad, notas?, puesto?, client_uuid }]
r.post('/cuentas/:ref/comanda', h(async (req, res) => {
  const lineas = Array.isArray(req.body.items) ? req.body.items.slice(0, 60) : [];
  if (!lineas.length) throw new ErrorNegocio('No hay nada para enviar');
  const uuid = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  await transaccion(async db => {
    const cuenta = await buscarCuenta(db, req, req.params.ref, { bloquear: true });
    if (uuid) {
      const { rows: [ya] } = await db.query('SELECT id, numero FROM comandas WHERE client_uuid = $1', [uuid]);
      if (ya) return res.json({ ...ya, duplicado: true }); // reenvío sin señal
    }
    if (cuenta.estado !== 'abierta') throw new ErrorNegocio('La cuenta ya está cerrada');
    const armadas = [];
    for (const l of lineas) {
      const a = await armarLinea(db, cuenta.negocio_id, l), adicionales = limpiarAdicionales(l.adicionales);
      if (adicionales && a.opciones?.bebida) a.opciones.adicionales = adicionales; // bebida con platos que no la traen
      armadas.push({ ...a, uuid: UUID_RE.test(l.client_uuid || '') ? l.client_uuid : null });
    }
    const comanda = await nuevaComanda(db, { cuentaId: cuenta.id, turnoId: cuenta.turno_caja_id, usuarioId: req.usuario.id, uuid });
    for (const a of armadas) {
      await db.query(
        `INSERT INTO cuenta_items (cuenta_id, menu_item_id, nombre, precio, cantidad, notas, client_uuid, presentacion_id, opciones, puesto, comanda_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (client_uuid) DO NOTHING`,
        [cuenta.id, a.menu_item_id, a.nombre, a.precio, a.cantidad, a.notas, a.uuid, a.presentacion_id,
         a.opciones ? JSON.stringify(a.opciones) : null, a.puesto, comanda.id]);
    }
    await cuadrarExtras(db, cuenta.id);
    res.status(201).json(comanda);
  });
}));

// El mesero llevó a la mesa lo que estaba listo (o todo: todo = true).
r.post('/cuentas/:ref/entregar', h(async (req, res) => {
  const cuenta = await buscarCuenta(pool, req, req.params.ref);
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter(Boolean) : null;
  const { rowCount } = await pool.query(
    `UPDATE cuenta_items SET estado = 'entregado', entregado_en = now()
     WHERE cuenta_id = $1 AND estado IN (${req.body.todo ? "'pendiente', 'listo'" : "'listo'"}) AND ($2::int[] IS NULL OR id = ANY($2::int[]))`,
    [cuenta.id, ids]);
  res.json({ entregados: rowCount });
}));

// Marcar platos desde la cuenta de la mesa (no todo sale al mismo tiempo):
// 'entregado', o 'pendiente' para deshacerlo (vuelve a la cocina). 'listo' solo
// queda por celulares que no han recargado la app.
r.post('/cuentas/:ref/estado-items', h(async (req, res) => {
  const cuenta = await buscarCuenta(pool, req, req.params.ref);
  if (cuenta.estado !== 'abierta') throw new ErrorNegocio('Esta cuenta ya se cerró');
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter(Boolean).slice(0, 100) : [];
  const estado = req.body.estado;
  if (!ids.length || !['pendiente', 'listo', 'entregado'].includes(estado)) throw new ErrorNegocio('Falta qué marcar');
  const { rowCount } = estado === 'pendiente'
    ? await pool.query(
        `UPDATE cuenta_items SET estado = 'pendiente', listo_en = NULL, entregado_en = NULL
         WHERE cuenta_id = $1 AND id = ANY($2::int[]) AND estado IN ('listo', 'entregado') AND menu_item_id IS NOT NULL`, [cuenta.id, ids])
    : estado === 'listo'
    ? await pool.query(
        `UPDATE cuenta_items SET estado = 'listo', listo_en = COALESCE(listo_en, now()), entregado_en = NULL
         WHERE cuenta_id = $1 AND id = ANY($2::int[]) AND estado IN ('pendiente', 'entregado') AND menu_item_id IS NOT NULL`, [cuenta.id, ids])
    : await pool.query(
        `UPDATE cuenta_items SET estado = 'entregado', entregado_en = now(), listo_en = COALESCE(listo_en, now())
         WHERE cuenta_id = $1 AND id = ANY($2::int[]) AND estado IN ('pendiente', 'listo')`, [cuenta.id, ids]);
  res.json({ cambiados: rowCount });
}));

// La cuenta a la que llegan las transferencias del negocio (Bancolombia o
// Nequi). La decide el servidor: lo que mande un celular viejo no cuenta.
async function cuentaTransferencias(db, negocioId) {
  const { rows: [c] } = await db.query(
    `SELECT id FROM cuentas_dinero WHERE negocio_id = $1 AND activo AND tipo IN ('banco', 'nequi') ORDER BY orden, id LIMIT 1`, [negocioId]);
  if (!c) throw new ErrorNegocio('Este negocio no tiene cuenta para transferencias');
  return c.id;
}

// Cobrar: pagos = [{ metodo, monto }]. Se puede dividir entre varios métodos.
// Si una parte es fiada, cliente = { id } o { client_uuid, nombre, telefono }. Las vueltas no se registran: solo lo que
// realmente se queda el negocio.
r.post('/cuentas/:ref/pagar', h(async (req, res) => {
  await transaccion(async db => {
    const cuenta = await buscarCuenta(db, req, req.params.ref, { bloquear: true });
    if (cuenta.estado === 'pagada') return res.json({ ok: true, ya_pagada: true }); // reenvío sin señal
    if (cuenta.estado !== 'abierta') throw new ErrorNegocio('La cuenta está anulada');

    const descuento = Math.max(0, Number(req.body.descuento) || 0);
    const total = await totalCuenta(db, cuenta.id);
    if (total <= 0) throw new ErrorNegocio('La cuenta no tiene platos');
    // El anticipo de la reserva ya entró a Finanzas: aquí se descuenta.
    const aPagar = Math.max(0, total - descuento - Number(cuenta.anticipo || 0));

    const pagos = (req.body.pagos || []).filter(p => Number(p.monto) > 0);
    if (!pagos.length && aPagar > 0) throw new ErrorNegocio('Agrega cómo pagaron');
    for (const p of pagos) {
      if (!METODOS_COBRO.includes(p.metodo)) throw new ErrorNegocio('Método de pago inválido');
    }
    // Propina: aparte de lo vendido (no entra en ventas ni en la caja).
    const propina = Math.max(0, Math.round(Number(req.body.propina?.monto) || 0));
    const propinaMetodo = propina > 0 ? req.body.propina?.metodo : null;
    if (propina > 0 && !METODOS.includes(propinaMetodo)) throw new ErrorNegocio('Elige cómo dejaron la propina');
    // Pueden dejar la devuelta completa; el tope solo ataja un cero de más.
    if (propina > Math.max(total * 2, 100000)) throw new ErrorNegocio('Revisa la propina: es mucho más que la cuenta');
    const destino = propinaMetodo === 'transferencia' || pagos.some(p => p.metodo === 'transferencia')
      ? await cuentaTransferencias(db, cuenta.negocio_id) : null;
    const propinaCuenta = propinaMetodo === 'transferencia' ? destino : null;
    const pagado = pagos.reduce((a, p) => a + Number(p.monto), 0);
    if (Math.abs(pagado - aPagar) > 0.5) {
      throw new ErrorNegocio(`Los pagos suman ${pagado.toLocaleString('es-CO')} y la cuenta es ${aPagar.toLocaleString('es-CO')}`);
    }

    const fiado = pagos.filter(p => p.metodo === 'fiado').reduce((a, p) => a + Number(p.monto), 0);
    if (fiado > 0) {
      const cliente = await clienteParaFiar(db, cuenta.negocio_id, req.body.cliente, req.usuario.id);
      if (!cliente) throw new ErrorNegocio('Elige a quién se le fía');
      await db.query('UPDATE clientes SET activo = true WHERE id = $1 AND NOT activo', [cliente.id]);
      await db.query(
        `INSERT INTO cliente_movimientos (cliente_id, tipo, monto, cuenta_id, usuario_id, creado_en) VALUES ($1, 'fiado', $2, $3, $4, COALESCE($5::timestamptz, now()))`,
        [cliente.id, fiado, cuenta.id, req.usuario.id, req.body.fecha || null]);
    }
    for (const p of pagos) {
      await db.query(
        `INSERT INTO cuenta_pagos (cuenta_id, metodo, monto, cuenta_dinero_id) VALUES ($1, $2, $3, $4)`,
        [cuenta.id, p.metodo, Number(p.monto), p.metodo === 'transferencia' ? destino : null]
      );
    }
    // Lo que seguía en cocina o sin entregar sale del tablero.
    await db.query(`UPDATE cuenta_items SET estado = 'entregado', entregado_en = COALESCE(entregado_en, now()) WHERE cuenta_id = $1 AND estado IN ('pendiente', 'listo')`, [cuenta.id]);
    await db.query(
      `UPDATE cuentas_mesa SET estado = 'pagada', cerrada_en = COALESCE($2::timestamptz, now()), descuento = $3,
         propina = $4, propina_metodo = $5, propina_cuenta_dinero_id = $6 WHERE id = $1`,
      [cuenta.id, req.body.fecha || null, descuento, propina, propinaMetodo, propinaCuenta]
    );
    // La mesa (y las que se juntaron) quedan por limpiar.
    if (cuenta.mesa_id) {
      await db.query('UPDATE mesas SET por_limpiar = true WHERE id = ANY($1::int[])', [[cuenta.mesa_id, ...(cuenta.mesas_unidas || [])]]);
    }
    res.json({ ok: true, total, descuento });
  });
}));

// Corregir cómo se pagó una cuenta ya cobrada: { que: 'pago' | 'propina', de, a }
// (efectivo ↔ transferencia). El total no cambia. Si la caja de ese día ya se
// cerró, se rehacen su cuadre y lo que quedó en Finanzas; lo que contaron, no.
r.post('/cuentas/:ref/corregir-pago', requiereRol('admin'), h(async (req, res) => {
  const { que = 'pago', de, a } = req.body || {};
  const CORREGIBLES = ['efectivo', 'transferencia'];
  if (!['pago', 'propina'].includes(que) || !CORREGIBLES.includes(de) || !CORREGIBLES.includes(a) || de === a) throw new ErrorNegocio('Elige efectivo o transferencia');
  await transaccion(async db => {
    const { turno_caja_id } = await buscarCuenta(db, req, req.params.ref);
    // Primero el turno (como al cerrar la caja), para no cruzarse con un cierre.
    const { rows: [turno] } = await db.query('SELECT * FROM turnos_caja WHERE id = $1 FOR UPDATE', [turno_caja_id]);
    const cuenta = await buscarCuenta(db, req, req.params.ref, { bloquear: true });
    if (cuenta.estado !== 'pagada' || !turno) throw new ErrorNegocio('Esa cuenta no está cobrada');
    const registrado = turno.estado === 'recibido';
    const antes = await resumenTurno(db, turno);
    const lineasAntes = registrado ? await lineasCierre(db, turno, antes) : null;

    const destino = a === 'transferencia' ? await cuentaTransferencias(db, cuenta.negocio_id) : null;
    const { rowCount } = que === 'pago'
      ? await db.query('UPDATE cuenta_pagos SET metodo = $3, cuenta_dinero_id = $4 WHERE cuenta_id = $1 AND metodo = $2', [cuenta.id, de, a, destino])
      : await db.query('UPDATE cuentas_mesa SET propina_metodo = $3, propina_cuenta_dinero_id = $4 WHERE id = $1 AND propina_metodo = $2 AND propina > 0', [cuenta.id, de, a, destino]);
    if (!rowCount) throw new ErrorNegocio('Eso ya estaba cambiado. Vuelve a abrir la cuenta', 409);
    await db.query('UPDATE cuentas_mesa SET pago_corregido_por = $2, pago_corregido_en = now() WHERE id = $1', [cuenta.id, req.usuario.id]);

    if (turno.estado !== 'abierto') {
      const despues = await resumenTurno(db, turno);
      const { rows: [nuevo] } = await db.query('UPDATE turnos_caja SET efectivo_esperado = efectivo_esperado + $2 WHERE id = $1 RETURNING *',
        [turno.id, despues.efectivo_esperado - antes.efectivo_esperado]);
      if (registrado) await ajustarCierre(db, nuevo, lineasAntes, await lineasCierre(db, nuevo, despues));
    }
  });
  res.json({ ok: true });
}));

// ---------- comprobantes de transferencia ----------
// Va aparte del cobro: si la foto falla, la cuenta igual queda cobrada.
r.post('/cuentas/:ref/comprobante', h(async (req, res) => {
  const cuenta = await buscarCuenta(pool, req, req.params.ref);
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(req.body.imagen || '');
  if (!m) throw new ErrorNegocio('La foto debe ser JPG, PNG o WebP');
  const imagen = Buffer.from(m[2], 'base64');
  if (imagen.length > 700 * 1024) throw new ErrorNegocio('La foto es muy pesada', 413);
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM comprobantes_pago WHERE cuenta_id = $1', [cuenta.id]);
  if (n >= 10) throw new ErrorNegocio('Esta cuenta ya tiene 10 comprobantes');
  await pool.query(
    `INSERT INTO comprobantes_pago (cuenta_id, client_uuid, imagen, tipo, usuario_id) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (client_uuid) DO NOTHING`,
    [cuenta.id, UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null, imagen, m[1], req.usuario.id]);
  res.status(201).json({ ok: true });
}));

r.get('/comprobantes/:id', h(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) throw new ErrorNegocio('No existe', 404);
  const { rows: [f] } = await pool.query(
    `SELECT p.imagen, p.tipo, p.cuenta_id, COALESCE(c.negocio_id, cl.negocio_id) AS negocio_id FROM comprobantes_pago p
     LEFT JOIN cuentas_mesa c ON c.id = p.cuenta_id
     LEFT JOIN cliente_movimientos a ON a.id = p.abono_id LEFT JOIN clientes cl ON cl.id = a.cliente_id WHERE p.id = $1`, [req.params.id]);
  if (!f) throw new ErrorNegocio('No existe', 404);
  // Los de las cuentas cobradas los revisa Yoni; el encargado ve los de abonos de clientes.
  if (!puedeVerNegocio(req.usuario, f.negocio_id) || (f.cuenta_id && req.usuario.rol !== 'admin')) throw new ErrorNegocio('Sin acceso', 403);
  res.set('Cache-Control', 'private, no-store').json({ imagen: `data:${f.tipo};base64,${f.imagen.toString('base64')}` });
}));

// Cuentas cobradas de un turno, con cada plato, su precio y cómo pagaron.
r.get('/ventas', requiereRol('admin'), h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  if (!/^\d{1,9}$/.test(req.query.turno_id || '')) throw new ErrorNegocio('Falta el turno');
  const { rows } = await pool.query(
    `SELECT c.id, c.tipo, c.cerrada_en, COALESCE(m.nombre, c.nombre, 'Para llevar') AS donde,
            c.descuento::float AS descuento, c.anticipo::float AS anticipo, c.propina::float AS propina, c.propina_metodo,
            c.pago_corregido_en, (SELECT u.nombre FROM usuarios u WHERE u.id = c.pago_corregido_por) AS pago_corregido_por,
            (SELECT cl.nombre FROM cliente_movimientos f JOIN clientes cl ON cl.id = f.cliente_id WHERE f.cuenta_id = c.id) AS fiado_a,
            COALESCE((SELECT json_agg(json_build_object('id', i.id, 'nombre', i.nombre, 'precio', i.precio::float,
                'cantidad', i.cantidad, 'notas', i.notas, 'opciones', i.opciones) ORDER BY i.id)
              FROM cuenta_items i WHERE i.cuenta_id = c.id AND i.estado NOT IN ('anulado', 'por_confirmar')), '[]') AS items,
            COALESCE((SELECT json_agg(p) FROM (SELECT metodo, SUM(monto)::float AS monto FROM cuenta_pagos
              WHERE cuenta_id = c.id GROUP BY metodo ORDER BY metodo) p), '[]') AS pagos
     FROM cuentas_mesa c LEFT JOIN mesas m ON m.id = c.mesa_id
     WHERE c.negocio_id = $1 AND c.turno_caja_id = $2 AND c.estado = 'pagada'
     ORDER BY c.cerrada_en DESC`, [negocioId, Number(req.query.turno_id)]);
  res.json(rows);
}));

// Total que ha entrado por transferencia (cuentas, propinas y abonos): hoy,
// la semana, el mes y día por día. Solo lo ve Yoni.
r.get('/transferencias/total', requiereRol('admin'), h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const hoy = diaNegocio(), lunes = lunesDe(hoy), mes = hoy.slice(0, 8) + '01';
  const { rows } = await pool.query(
    `SELECT to_char((en AT TIME ZONE 'America/Bogota' - interval '6 hours')::date, 'YYYY-MM-DD') AS fecha,
            SUM(monto + propina)::float AS total, SUM(propina)::float AS propinas, COUNT(*)::int AS cantidad
     FROM (
       SELECT c.cerrada_en AS en,
              COALESCE((SELECT SUM(p.monto) FROM cuenta_pagos p WHERE p.cuenta_id = c.id AND p.metodo = 'transferencia'), 0) AS monto,
              CASE WHEN c.propina_metodo = 'transferencia' THEN COALESCE(c.propina, 0) ELSE 0 END AS propina
       FROM cuentas_mesa c WHERE c.negocio_id = $1 AND c.estado = 'pagada' AND c.cerrada_en >= ($2::date + interval '6 hours') AT TIME ZONE 'America/Bogota'
       UNION ALL
       SELECT a.creado_en, a.monto, 0 FROM cliente_movimientos a JOIN clientes cl ON cl.id = a.cliente_id
       WHERE cl.negocio_id = $1 AND a.tipo = 'abono' AND a.metodo = 'transferencia' AND NOT a.anulado AND a.creado_en >= ($2::date + interval '6 hours') AT TIME ZONE 'America/Bogota') t
     WHERE monto + propina > 0 GROUP BY 1 ORDER BY 1 DESC`, [negocioId, lunes < mes ? lunes : mes]);
  const suma = (desde, campo = 'total') => rows.filter(d => d.fecha >= desde).reduce((a, d) => a + d[campo], 0);
  res.json({ hoy: suma(hoy), cantidad_hoy: suma(hoy, 'cantidad'), semana: suma(lunes), mes: suma(mes), propinas_mes: suma(mes, 'propinas'), dias: rows });
}));

// Transferencias cobradas (las últimas, o las de un turno) con sus fotos.
r.get('/transferencias', requiereRol('admin'), h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const turno = /^\d+$/.test(req.query.turno_id || '') ? Number(req.query.turno_id) : null;
  const { rows } = await pool.query(
    `SELECT * FROM (
       SELECT c.id, false AS abono, c.cerrada_en, COALESCE(m.nombre, c.nombre, 'Para llevar') AS donde, c.tipo = 'domicilio' AS domicilio,
              (COALESCE((SELECT SUM(p.monto) FROM cuenta_pagos p WHERE p.cuenta_id = c.id AND p.metodo = 'transferencia'), 0)
                + CASE WHEN c.propina_metodo = 'transferencia' THEN COALESCE(c.propina, 0) ELSE 0 END)::float AS monto,
              ARRAY(SELECT f.id FROM comprobantes_pago f WHERE f.cuenta_id = c.id ORDER BY f.id) AS fotos
       FROM cuentas_mesa c LEFT JOIN mesas m ON m.id = c.mesa_id
       WHERE c.negocio_id = $1 AND c.estado = 'pagada' AND ($2::int IS NULL OR c.turno_caja_id = $2)
       UNION ALL
       SELECT a.id, true, a.creado_en, 'Abono de ' || cl.nombre, false, a.monto::float,
              ARRAY(SELECT f.id FROM comprobantes_pago f WHERE f.abono_id = a.id ORDER BY f.id)
       FROM cliente_movimientos a JOIN clientes cl ON cl.id = a.cliente_id
       WHERE cl.negocio_id = $1 AND a.tipo = 'abono' AND a.metodo = 'transferencia' AND NOT a.anulado AND ($2::int IS NULL OR a.turno_caja_id = $2)) t
     WHERE monto > 0 ORDER BY cerrada_en DESC LIMIT 200`, [negocioId, turno]);
  res.json(rows);
}));

r.post('/cuentas/:ref/anular', h(async (req, res) => {
  const cuenta = await buscarCuenta(pool, req, req.params.ref);
  if (cuenta.estado === 'anulada') return res.json({ ok: true });
  if (cuenta.estado !== 'abierta') throw new ErrorNegocio('Esa cuenta ya se cobró');
  // Con platos hace falta el motivo: queda guardado y se avisa al encargado y a Yoni.
  const total = await totalCuenta(pool, cuenta.id);
  const motivo = typeof req.body.motivo === 'string' ? req.body.motivo.trim().slice(0, 200) : '';
  if (total > 0 && !motivo) throw new ErrorNegocio('Escribe por qué se anula esta cuenta');
  await transaccion(async db => {
    await db.query(`UPDATE cuentas_mesa SET estado = 'anulada', cerrada_en = now(), anulada_por = $2, motivo_anulacion = $3 WHERE id = $1`,
      [cuenta.id, req.usuario.id, motivo || null]);
    // Lo que estaba en la cocina, en la barra o por confirmar se cae con la
    // cuenta: desaparece de la cocina y de Pedidos (por algo se anuló).
    await db.query(
      `UPDATE cuenta_items SET estado = 'anulado', anulado_en = NULL
       WHERE cuenta_id = $1 AND estado IN ('pendiente', 'listo', 'por_confirmar')`, [cuenta.id]);
  });
  if (total > 0) {
    const { rows: [d] } = await pool.query(
      `SELECT COALESCE(m.nombre, c.nombre, 'Para llevar') AS donde, n.nombre AS negocio,
              ARRAY(SELECT u.id FROM usuarios u WHERE u.rol = 'encargado' AND u.negocio_id = c.negocio_id AND u.activo AND u.id <> $2) AS encargados
       FROM cuentas_mesa c LEFT JOIN mesas m ON m.id = c.mesa_id JOIN negocios n ON n.id = c.negocio_id WHERE c.id = $1`, [cuenta.id, req.usuario.id]);
    const plata = '$' + Math.round(total).toLocaleString('es-CO');
    avisar({ admins: true, usuarios: d.encargados }, {
      titulo: `${d.negocio}: anularon ${/^\d+$/.test(d.donde) ? 'la mesa ' + d.donde : d.donde}`,
      cuerpo: `${req.usuario.nombre} anuló una cuenta de ${plata}. Motivo: ${motivo}`,
      url: '/caja', etiqueta: `anulada-${cuenta.id}`,
    });
  }
  res.json({ ok: true });
}));

// Pasar la cuenta a otra mesa (mesa_id) o juntarle otras (mesas_unidas).
// Al cambiarse, las mesas de antes quedan libres (por limpiar si ya les habían
// servido), los llamados se van con ellos y la cocina ve el cambio.
async function acomodarMesas(db, cuentaId, req) {
  const destino = Number(req.body.mesa_id) || null;
  const pedidas = Array.isArray(req.body.mesas_unidas) ? [...new Set(req.body.mesas_unidas.map(Number).filter(Boolean))].slice(0, 12) : null;
  if (!destino && !pedidas) return;
  const { rows: [c] } = await db.query('SELECT id, negocio_id, tipo, mesa_id, mesas_unidas, nombre FROM cuentas_mesa WHERE id = $1 FOR UPDATE', [cuentaId]);
  if (c.tipo === 'domicilio') throw new ErrorNegocio('Un domicilio no va en una mesa');
  const principal = destino || c.mesa_id, cambia = principal !== c.mesa_id;
  if (!principal) throw new ErrorNegocio('Primero escoge la mesa');
  const unidas = (pedidas || (cambia ? [] : c.mesas_unidas || [])).filter(id => id !== principal);
  const ahora = [principal, ...unidas], antes = [c.mesa_id, ...(c.mesas_unidas || [])].filter(Boolean);
  const { rows: mesas } = await db.query('SELECT id, nombre FROM mesas WHERE id = ANY($1::int[]) AND negocio_id = $2 ORDER BY id FOR UPDATE', [[...new Set([...ahora, ...antes])], c.negocio_id]);
  const nombre = id => mesas.find(m => m.id === id)?.nombre;
  if (ahora.some(id => !nombre(id))) throw new ErrorNegocio('Esa mesa ya no existe');
  const { rows: otras } = await db.query(
    `SELECT o.id, o.mesa_id, o.mesas_unidas, o.reserva_id, EXISTS (SELECT 1 FROM cuenta_items i WHERE i.cuenta_id = o.id AND i.estado <> 'anulado') AS con_pedido
     FROM cuentas_mesa o WHERE o.estado = 'abierta' AND o.id <> $1 AND (o.mesa_id = ANY($2::int[]) OR o.mesas_unidas && $2::int[]) FOR UPDATE`, [c.id, ahora]);
  for (const o of otras) {
    const donde = nombre([o.mesa_id, ...(o.mesas_unidas || [])].find(id => ahora.includes(id)));
    if (o.con_pedido || o.reserva_id) throw new ErrorNegocio(`La mesa ${donde} ya tiene una cuenta abierta`, 409);
    const otro = quienesEstan(o.id).find(p => p.anotando && p.usuario_id !== req.usuario.id);
    if (otro) throw new ErrorNegocio(`${otro.nombre} está anotando un pedido en ${donde}`, 409);
    // Tocaron la mesa y quedó una cuenta sin nada: no estorba.
    await db.query(`UPDATE cuentas_mesa SET estado = 'anulada', cerrada_en = now(), anulada_por = $2, motivo_anulacion = 'Estaba vacía: pasaron otra cuenta a esa mesa' WHERE id = $1`, [o.id, req.usuario.id]);
  }
  await db.query(`UPDATE cuentas_mesa SET mesa_id = $2, mesas_unidas = $3::int[], tipo = 'mesa' WHERE id = $1`, [c.id, principal, unidas]);
  await db.query('UPDATE mesas SET por_limpiar = false WHERE id = ANY($1::int[])', [ahora]);
  if (!cambia) return;
  const quedan = antes.filter(id => !ahora.includes(id));
  if (quedan.length) {
    await db.query(
      `UPDATE mesas SET por_limpiar = true WHERE id = ANY($1::int[])
         AND EXISTS (SELECT 1 FROM cuenta_items WHERE cuenta_id = $2 AND estado = 'entregado' AND menu_item_id IS NOT NULL)`, [quedan, c.id]);
    await db.query('UPDATE llamados SET mesa_id = $2 WHERE mesa_id = ANY($1::int[]) AND atendido_en IS NULL', [quedan, principal]);
  }
  await db.query(
    `UPDATE cuenta_items SET cambiado_en = now(),
       -- Se suma a otro cambio que la cocina deba ver, sin repetir mudanzas.
       cambio = left(concat_ws(' · ', $2::text, NULLIF(regexp_replace(COALESCE(cambio, ''), '^Cambio de mesa: [^·]*( · )?', ''), '')), 200)
     WHERE cuenta_id = $1 AND estado IN ('pendiente', 'listo') AND menu_item_id IS NOT NULL`,
    [c.id, `Cambio de mesa: ${nombre(c.mesa_id) || c.nombre || 'Para llevar'} → ${nombre(principal)}`.slice(0, 190)]);
}

// Mover la cuenta a otra mesa, cambiarle el nombre o pasarla a "para llevar".
r.patch('/cuentas/:ref', h(async (req, res) => {
  const cuenta = await buscarCuenta(pool, req, req.params.ref);
  if (cuenta.estado !== 'abierta') throw new ErrorNegocio('La cuenta ya está cerrada');
  await transaccion(db => acomodarMesas(db, cuenta.id, req));
  const texto = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) || null : undefined);
  await pool.query(
    `UPDATE cuentas_mesa SET nombre = COALESCE($2, nombre),
       telefono = CASE WHEN $3::boolean THEN $4 ELSE telefono END,
       direccion = CASE WHEN $5::boolean THEN $6 ELSE direccion END,
       pago_previsto = CASE WHEN $7::boolean THEN $8 ELSE pago_previsto END,
       para_llevar = COALESCE($9, para_llevar),
       -- La hora es de los pedidos para llevar: si lo comen aquí, se quita.
       para_cuando = CASE WHEN tipo <> 'domicilio' AND NOT COALESCE($9, para_llevar) THEN NULL WHEN $10::boolean THEN $11 ELSE para_cuando END
     WHERE id = $1`,
    [cuenta.id, req.body.nombre?.trim() || null,
     req.body.telefono !== undefined, texto(req.body.telefono, 30) ?? null,
     req.body.direccion !== undefined, texto(req.body.direccion, 200) ?? null,
     req.body.pago_previsto !== undefined, texto(req.body.pago_previsto, 15) ?? null,
     typeof req.body.para_llevar === 'boolean' ? req.body.para_llevar : null,
     req.body.para_cuando !== undefined, texto(req.body.para_cuando, 30) ?? null]);
  // Bebidas que ya se llevaron a la mesa: { nombre: cuántas }. Solo cambia las que vienen.
  const llevadas = req.body.bebidas_llevadas;
  if (llevadas && typeof llevadas === 'object' && !Array.isArray(llevadas)) {
    const buenas = Object.fromEntries(Object.entries(llevadas).slice(0, 30)
      .filter(([k, n]) => k && k.length <= 120 && Number.isInteger(n) && n >= 0 && n <= 500));
    await pool.query('UPDATE cuentas_mesa SET bebidas_llevadas = bebidas_llevadas || $2::jsonb WHERE id = $1', [cuenta.id, JSON.stringify(buenas)]);
  }
  // Cambió a "para llevar" (o al revés): la cocina lo ve en lo que tiene pendiente.
  if (typeof req.body.para_llevar === 'boolean' && req.body.para_llevar !== cuenta.para_llevar) {
    await pool.query(
      `UPDATE cuenta_items SET cambiado_en = now(), cambio = $2 WHERE cuenta_id = $1 AND estado IN ('pendiente', 'listo') AND menu_item_id IS NOT NULL`,
      [cuenta.id, req.body.para_llevar ? 'Ahora es TODO PARA LLEVAR' : 'Ya no es para llevar: lo comen aquí']);
  }
  res.json({ ok: true });
}));

// El domicilio salió: lo que faltaba queda entregado.
// Corregir los datos del domicilio (todos de una vez).
r.put('/cuentas/:ref/domicilio', h(async (req, res) => {
  const cuenta = await buscarCuenta(pool, req, req.params.ref);
  if (cuenta.tipo !== 'domicilio') throw new ErrorNegocio('Esta cuenta no es un domicilio');
  const d = datosDomicilio(req.body);
  if (!d.nombre && !d.telefono) throw new ErrorNegocio('Escribe el nombre o el teléfono');
  await pool.query(
    `UPDATE cuentas_mesa SET nombre = $2, telefono = $3, direccion = $4, barrio = $5, referencia = $6, pago_previsto = $7,
       paga_con = $8, para_cuando = $9, notas_domicilio = $10, entrega = $11 WHERE id = $1`,
    [cuenta.id, d.nombre, d.telefono, d.direccion, d.barrio, d.referencia, d.pago_previsto, d.paga_con, d.para_cuando, d.notas_domicilio, d.entrega]);
  // Si ahora lo recogen en el local, se quita el envío; si vuelve a domicilio, se pone.
  if (cuenta.estado === 'abierta') {
    if (d.entrega === 'recoger') {
      await pool.query(`UPDATE cuenta_items SET estado = 'anulado' WHERE cuenta_id = $1 AND menu_item_id IS NULL AND nombre = 'Domicilio (envío)'`, [cuenta.id]);
    } else if (cuenta.entrega === 'recoger') {
      await agregarEnvio(pool, cuenta.id, await costoEnvio(pool, cuenta.negocio_id));
    }
  }
  res.json({ ok: true });
}));

// { anotando: n } = cuántos platos lleva anotados sin enviar; { salir: true } al irse.
r.post('/cuentas/:ref/presencia', h(async (req, res) => {
  const cuenta = await buscarCuenta(pool, req, req.params.ref);
  if (!presencia.has(cuenta.id)) presencia.set(cuenta.id, new Map());
  if (req.body.salir) presencia.get(cuenta.id).delete(req.usuario.id);
  else presencia.get(cuenta.id).set(req.usuario.id, { nombre: req.usuario.nombre, anotando: Math.max(0, Math.min(99, Number(req.body.anotando) || 0)), en: Date.now() });
  if (presencia.size > 500) presencia.clear();
  res.json({ atienden: quienesEstan(cuenta.id).filter(p => p.usuario_id !== req.usuario.id) });
}));

r.post('/cuentas/:ref/enviado', h(async (req, res) => {
  const cuenta = await buscarCuenta(pool, req, req.params.ref);
  if (cuenta.estado !== 'abierta') return res.json({ ok: true });
  await pool.query(`UPDATE cuentas_mesa SET enviado_en = COALESCE(enviado_en, now()) WHERE id = $1`, [cuenta.id]);
  await pool.query(
    `UPDATE cuenta_items SET estado = 'entregado', entregado_en = COALESCE(entregado_en, now()) WHERE cuenta_id = $1 AND estado IN ('pendiente', 'listo')`,
    [cuenta.id]);
  res.json({ ok: true });
}));

// ---------- menú del día y enlace de domicilios ----------
const hoyBogota = `(now() AT TIME ZONE 'America/Bogota')::date`;
r.get('/menu-dia', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const { rows: [hoy] } = await pool.query(`SELECT texto, bebidas, actualizado_en FROM menu_dia WHERE negocio_id = $1 AND fecha = ${hoyBogota}`, [negocioId]);
  const { rows: [antes] } = hoy ? { rows: [] } : await pool.query(
    `SELECT texto, fecha FROM menu_dia WHERE negocio_id = $1 AND fecha < ${hoyBogota} AND texto <> '' ORDER BY fecha DESC LIMIT 1`, [negocioId]);
  const { rows: [n] } = await pool.query('SELECT domicilio_token, bebidas_fijas, precio_bebida_extra::float AS precio_bebida_extra, precio_jarra_extra::float AS precio_jarra_extra FROM negocios WHERE id = $1', [negocioId]);
  // El del ciclo para hoy (si hay ciclo y hoy le toca un día).
  const ciclo = await cicloDe(pool, negocioId);
  const delCiclo = ciclo?.dias.find(d => d.fecha === ciclo.hoy);
  res.set('Cache-Control', 'no-store').json({
    texto: hoy?.texto || '', bebidas: hoy?.bebidas || [], bebidas_fijas: n?.bebidas_fijas || [], precio_bebida_extra: n?.precio_bebida_extra ?? 0, precio_jarra_extra: n?.precio_jarra_extra ?? 0, anterior: antes || null, domicilio_token: n?.domicilio_token || null,
    texto_platos: await textoHoy(negocioId),
    del_ciclo: delCiclo && delCiclo.platos.length ? { dia: delCiclo.dia, total: ciclo.dias.length, texto: textoDia(delCiclo.platos, await secoTrae(negocioId)) } : null,
    ciclo_fin: ciclo?.fin || null,
  });
}));

r.put('/menu-dia', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const texto = String(req.body.texto || '').slice(0, 3000);
  await pool.query(
    `INSERT INTO menu_dia (negocio_id, fecha, texto) VALUES ($1, ${hoyBogota}, $2)
     ON CONFLICT (negocio_id, fecha) DO UPDATE SET texto = EXCLUDED.texto, actualizado_en = now()`, [negocioId, texto]);
  res.json({ ok: true });
}));

// Bebidas del día: [ 'Jugo de mora', 'Limonada', … ]
r.put('/menu-dia/bebidas', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const lista = (Array.isArray(req.body.bebidas) ? req.body.bebidas : [])
    .map(b => String(b || '').trim().slice(0, 40)).filter(Boolean);
  const bebidas = lista.filter((b, i) => lista.findIndex(x => x.toLowerCase() === b.toLowerCase()) === i).slice(0, 12);
  await pool.query(
    `INSERT INTO menu_dia (negocio_id, fecha, bebidas) VALUES ($1, ${hoyBogota}, $2)
     ON CONFLICT (negocio_id, fecha) DO UPDATE SET bebidas = EXCLUDED.bebidas, actualizado_en = now()`, [negocioId, JSON.stringify(bebidas)]);
  res.json({ bebidas });
}));

// Bebidas que siempre hay (guandolo…), además de las del día.
r.put('/menu-dia/bebidas-fijas', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const lista = (Array.isArray(req.body.bebidas) ? req.body.bebidas : [])
    .map(b => String(b || '').trim().slice(0, 40)).filter(Boolean);
  const bebidas = lista.filter((b, i) => lista.findIndex(x => x.toLowerCase() === b.toLowerCase()) === i).slice(0, 8);
  await pool.query('UPDATE negocios SET bebidas_fijas = $2 WHERE id = $1', [negocioId, JSON.stringify(bebidas)]);
  res.json({ bebidas });
}));

// Cuánto vale cada bebida de más, o la jarra (0 = no se cobra). Solo Yoni.
r.put('/menu-dia/bebida-extra', requiereRol('admin'), h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const precio = Math.round(Number(req.body.precio));
  if (!(precio >= 0 && precio <= 1000000)) throw new ErrorNegocio('Precio inválido');
  await pool.query(`UPDATE negocios SET ${req.body.jarra === true ? 'precio_jarra_extra' : 'precio_bebida_extra'} = $2 WHERE id = $1`, [negocioId, precio]);
  res.json({ precio });
}));

// Barrios a donde más han llevado (últimos 6 meses), para elegirlos de un toque.
r.get('/barrios', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const { rows } = await pool.query(
    `SELECT mode() WITHIN GROUP (ORDER BY trim(barrio)) AS barrio FROM cuentas_mesa
     WHERE negocio_id = $1 AND tipo = 'domicilio' AND estado <> 'anulada' AND trim(COALESCE(barrio, '')) <> '' AND abierta_en > now() - interval '6 months'
     GROUP BY lower(trim(barrio)) ORDER BY count(*) DESC, 1 LIMIT 8`, [negocioId]);
  res.json(rows.map(b => b.barrio));
}));

r.post('/domicilios/enlace', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const { rows: [n] } = await pool.query('SELECT domicilio_token, bebidas_fijas FROM negocios WHERE id = $1', [negocioId]);
  let token = n?.domicilio_token;
  if (!token || req.body.nuevo) {
    token = crypto.randomBytes(9).toString('hex');
    await pool.query('UPDATE negocios SET domicilio_token = $2 WHERE id = $1', [negocioId, token]);
  }
  res.json({ token });
}));

// ---------- cierre ----------
// Al cerrar la caja todo entra solo a Finanzas (ventas, abonos, gastos,
// propinas y descuadre): Yoni solo mira cuánto le debieron entregar, no tiene
// que confirmarlo. Sin cuenta de Efectivo el turno queda 'cerrado' y se
// registra cuando la haya (al arrancar el servidor).
async function registrarCierre(db, turno, resumen) {
  const movs = await lineasCierre(db, turno, resumen);
  if (!movs) return null;
  for (const m of movs) await guardarLinea(db, turno, m);
  await db.query(`UPDATE turnos_caja SET estado = 'recibido', recibido_en = now() WHERE id = $1`, [turno.id]);
  return movs.length;
}

const guardarLinea = (db, turno, m) => db.query(
  `INSERT INTO movimientos (tipo, monto, fecha, cuenta_id, negocio_id, categoria_id, descripcion, turno_caja_id, usuario_id, pedido_proveedor_id, pago_empleado_id)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
  [m.tipo, m.monto, turno.cerrado_en, m.cuentaId, turno.negocio_id, m.categoria, m.descripcion.slice(0, 200), turno.id, turno.cerrado_por, m.pedidoId, m.pagoId]);

// Tras corregir una cuenta de una caja ya cerrada: deja en Finanzas solo lo que
// cambió (ventas en efectivo, transferencias, propinas, sobrante o faltante).
async function ajustarCierre(db, turno, antes, despues) {
  if (!antes || !despues) return;
  const clave = m => `${m.tipo}|${m.cuentaId}|${m.descripcion}`;
  const suma = lista => lista.reduce((t, m) => t.set(clave(m), (t.get(clave(m)) || 0) + m.monto), new Map());
  const a = suma(antes), d = suma(despues);
  for (const m of new Map([...antes, ...despues].map(x => [clave(x), x])).values()) {
    const era = a.get(clave(m)) || 0, es = d.get(clave(m)) || 0;
    if (Math.abs(era - es) < 0.5) continue;
    if (!era) { await guardarLinea(db, turno, { ...m, monto: es }); continue; }
    const params = [turno.id, m.tipo, m.cuentaId, m.descripcion.slice(0, 200)];
    const donde = 'WHERE turno_caja_id = $1 AND tipo = $2 AND cuenta_id = $3 AND descripcion = $4';
    const { rowCount } = es
      ? await db.query(`UPDATE movimientos SET monto = $5 ${donde}`, [...params, es])
      : await db.query(`DELETE FROM movimientos ${donde}`, params);
    if (rowCount !== 1) throw new ErrorNegocio('No se pudo corregir: los movimientos de ese cierre en Finanzas son distintos', 409);
  }
}

// Lo que un cierre deja en Finanzas; null = no hay cuenta de Efectivo.
async function lineasCierre(db, turno, resumen) {
  const { rows: cuentas } = await db.query('SELECT id, tipo FROM cuentas_dinero WHERE activo ORDER BY orden, id');
  const { rows: cats } = await db.query('SELECT id, nombre, tipo FROM categorias_movimiento');
  const cat = (nombre, tipo) => cats.find(c => c.nombre === nombre && c.tipo === tipo)?.id || null;
  const efectivoId = cuentas.find(c => c.tipo === 'efectivo')?.id;
  const datafonoId = cuentas.find(c => c.tipo === 'datafono')?.id;
  if (!efectivoId) return null;

  const dia = new Date(turno.abierto_en).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short' });
  const movs = [];
  const agregar = (tipo, monto, cuentaId, categoria, descripcion, pedidoId = null, pagoId = null) => {
    if (monto > 0.5 && cuentaId) movs.push({ tipo, monto, cuentaId, categoria, descripcion, pedidoId, pagoId });
  };
  const ventas = cat('Ventas del día', 'ingreso');
  agregar('ingreso', resumen.por_metodo.efectivo, efectivoId, ventas, `Ventas en efectivo ${dia}`);
  agregar('ingreso', resumen.por_metodo.tarjeta, datafonoId || efectivoId, ventas, `Ventas con tarjeta ${dia}`);
  for (const t of resumen.transferencias_por_cuenta) {
    agregar('ingreso', t.total, t.cuenta_dinero_id, ventas, `Transferencias ${dia}`);
  }
  // Lo fiado no entra: entra lo que abonaron en este turno.
  const abonos = cat('Abonos de clientes', 'ingreso');
  for (const a of resumen.abonos.lista) {
    agregar('ingreso', a.monto, a.metodo === 'transferencia' ? a.cuenta_dinero_id : a.metodo === 'tarjeta' ? datafonoId || efectivoId : efectivoId, abonos, `Abono de ${a.cliente} ${dia}`);
  }
  const { rows: gastos } = await db.query(
    `SELECT monto::float AS monto, descripcion, categoria_id, pedido_proveedor_id, pago_empleado_id FROM gastos_caja WHERE turno_caja_id = $1 AND NOT anulado`, [turno.id]);
  for (const g of gastos) {
    agregar('egreso', g.monto, efectivoId, g.categoria_id || cat('Gastos de caja', 'egreso'), `Caja ${dia}: ${g.descripcion}`, g.pedido_proveedor_id, g.pago_empleado_id);
  }
  // Propinas que llegaron por tarjeta o transferencia: entran a la cuenta,
  // pero son del equipo (las de efectivo se reparten en el local).
  const propinas = cat('Propinas del equipo', 'ingreso');
  agregar('ingreso', resumen.propinas.tarjeta, datafonoId || efectivoId, propinas, `Propinas con tarjeta ${dia} (del equipo)`);
  for (const t of resumen.propinas.transferencias) agregar('ingreso', t.total, t.cuenta_dinero_id, propinas, `Propinas por transferencia ${dia} (del equipo)`);
  const diferencia = Number(turno.efectivo_contado) - Number(turno.efectivo_esperado);
  if (diferencia > 0.5) agregar('ingreso', diferencia, efectivoId, cat('Sobrante de caja', 'ingreso'), `Sobrante caja ${dia}`);
  if (diferencia < -0.5) agregar('egreso', -diferencia, efectivoId, cat('Faltante de caja', 'egreso'), `Faltante caja ${dia}`);

  return movs;
}

// Cierres de antes, cuando Yoni tenía que confirmarlos: se registran una vez.
async function registrarCierresPendientes() {
  const { rows } = await pool.query(`SELECT id FROM turnos_caja WHERE estado = 'cerrado' ORDER BY id`);
  for (const { id } of rows) {
    await transaccion(async db => {
      const { rows: [turno] } = await db.query(`SELECT * FROM turnos_caja WHERE id = $1 AND estado = 'cerrado' FOR UPDATE`, [id]);
      if (turno) await registrarCierre(db, turno, await resumenTurno(db, turno));
    });
  }
  return rows.length;
}

r.post('/cerrar', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  // Yoni cuenta la caja; el encargado solo dice cuánto entrega (la base se queda).
  const porEntrega = req.body.efectivo_contado == null && req.body.efectivo_entregado != null;
  const cifra = Number(porEntrega ? req.body.efectivo_entregado : req.body.efectivo_contado ?? NaN);
  if (!(cifra >= 0)) throw new ErrorNegocio('Escribe cuánto efectivo contaste');
  await transaccion(async db => {
    const { rows: [turno] } = await db.query(
      `SELECT * FROM turnos_caja WHERE negocio_id = $1 AND estado = 'abierto' FOR UPDATE`, [negocioId]);
    const pedido = /^\d+$/.test(String(req.body.turno_id || '')) ? Number(req.body.turno_id) : null;
    if (!turno || (pedido && pedido !== turno.id)) {
      // Reenvío desde la cola: si ese turno ya quedó cerrado, ok (y no se toca
      // la caja de hoy con un cierre de ayer que llegó tarde).
      if (pedido) {
        const { rows } = await db.query(
          `SELECT id FROM turnos_caja WHERE id = $1 AND negocio_id = $2 AND estado <> 'abierto'`, [pedido, negocioId]);
        if (rows[0]) return res.json({ ok: true, id: rows[0].id });
      }
      throw new ErrorNegocio('La caja no está abierta');
    }
    const { rows: [ab] } = await db.query(
      `SELECT COUNT(*)::int AS n FROM cuentas_mesa c
       WHERE c.turno_caja_id = $1 AND c.estado = 'abierta'
         AND EXISTS (SELECT 1 FROM cuenta_items i WHERE i.cuenta_id = c.id AND i.estado NOT IN ('anulado', 'por_confirmar'))`, [turno.id]);
    if (ab.n > 0) throw new ErrorNegocio(`Hay ${ab.n} cuenta(s) sin cobrar. Cóbralas o anúlalas antes de cerrar.`);
    // Las cuentas vacías se anulan solas.
    // Pedidos por QR que nadie confirmó se descartan.
    await db.query(
      `UPDATE cuenta_items SET estado = 'anulado' WHERE estado = 'por_confirmar'
       AND cuenta_id IN (SELECT id FROM cuentas_mesa WHERE turno_caja_id = $1)`, [turno.id]);
    await db.query(`UPDATE cuentas_mesa SET estado = 'anulada', cerrada_en = now() WHERE turno_caja_id = $1 AND estado = 'abierta'`, [turno.id]);

    const resumen = await resumenTurno(db, turno);
    const base = Number(turno.base_inicial);
    // Sin nada que entregar (los gastos se comieron parte de la base) queda lo que debe haber.
    const contado = !porEntrega ? cifra : cifra === 0 ? Math.max(0, Math.min(base, resumen.efectivo_esperado)) : base + cifra;
    // La base se queda en el negocio; lo demás se le entrega a Yoni.
    const entregado = Math.max(0, contado - base);
    const { rows: [cerrado] } = await db.query(
      `UPDATE turnos_caja SET estado = 'cerrado', cerrado_en = now(), cerrado_por = $2,
         efectivo_contado = $3, efectivo_esperado = $4, base_que_queda = $5, efectivo_entregado = $6, notas_cierre = $7
       WHERE id = $1 RETURNING *`,
      [turno.id, req.usuario.id, contado, resumen.efectivo_esperado, Math.min(base, contado), entregado,
       req.body.notas?.trim()?.slice(0, 500) || null]
    );
    await registrarCierre(db, cerrado, resumen);
    const diferencia = Math.round(contado - resumen.efectivo_esperado);
    const { rows: [neg] } = await db.query('SELECT nombre FROM negocios WHERE id = $1', [negocioId]);
    const plata = n => '$' + Math.round(n).toLocaleString('es-CO');
    avisar({ admins: true }, {
      titulo: `${neg.nombre} cerró caja`,
      cuerpo: `Vendió ${plata(resumen.ventas_total)}${resumen.por_metodo.fiado > 0 ? ` (fiado ${plata(resumen.por_metodo.fiado)})` : ''} · te deben entregar ${plata(entregado)} en efectivo` +
        (diferencia < 0 ? ` · faltaron ${plata(-diferencia)}` : diferencia > 0 ? ` · sobraron ${plata(diferencia)}` : ' · cuadró'),
      url: '/caja', etiqueta: `cierre-${turno.id}`,
    });
    res.json({ ok: true, id: turno.id, entregado, ...(req.usuario.rol === 'admin' ? { diferencia: contado - resumen.efectivo_esperado } : {}) });
  });
}));

// ---------- cierres anteriores (Yoni) ----------
// Sin ventas, gastos, abonos ni propinas: alguien abrió y cerró por error.
const cierreVacio = r => !(r.ventas_total > 0 || r.gastos_total > 0 || r.abonos?.total > 0 || r.propinas?.total > 0 || r.cuentas_pagadas > 0);

r.post('/turnos/:id/descartar', requiereRol('admin'), h(async (req, res) => {
  await transaccion(async db => {
    const { rows: [turno] } = await db.query(`SELECT * FROM turnos_caja WHERE id = $1 AND estado <> 'abierto' FOR UPDATE`, [Number(req.params.id) || 0]);
    if (!turno) throw new ErrorNegocio('Ese cierre no existe', 404);
    if (!cierreVacio(await resumenTurno(db, turno))) throw new ErrorNegocio('Ese cierre tiene ventas o gastos: no se puede quitar');
    await db.query('UPDATE turnos_caja SET descartado = true WHERE id = $1', [turno.id]);
    await db.query('UPDATE movimientos SET anulado = true WHERE turno_caja_id = $1', [turno.id]);
  });
  res.json({ ok: true });
}));

r.get('/turnos', requiereRol('admin'), h(async (req, res) => {
  const params = [];
  let filtro = 'AND NOT t.descartado';
  if (['abierto', 'cerrado', 'recibido'].includes(req.query.estado)) {
    params.push(req.query.estado);
    filtro += ` AND t.estado = $${params.length}`;
  }
  if (req.query.cerrados) filtro += ` AND t.estado <> 'abierto'`;
  if (req.query.recientes) filtro += ` AND t.cerrado_en > now() - interval '36 hours'`;
  if (/^\d+$/.test(req.query.negocio_id || '')) {
    params.push(Number(req.query.negocio_id));
    filtro += ` AND t.negocio_id = $${params.length}`;
  }
  const { rows } = await pool.query(
    `SELECT t.id, t.negocio_id, n.nombre AS negocio, n.color, t.estado, t.abierto_en, t.cerrado_en, t.recibido_en,
            t.base_inicial::float AS base_inicial, t.efectivo_contado::float AS efectivo_contado,
            t.efectivo_esperado::float AS efectivo_esperado, t.efectivo_entregado::float AS efectivo_entregado,
            t.notas_cierre, ua.nombre AS abierto_por, uc.nombre AS cerrado_por
     FROM turnos_caja t JOIN negocios n ON n.id = t.negocio_id
     LEFT JOIN usuarios ua ON ua.id = t.abierto_por LEFT JOIN usuarios uc ON uc.id = t.cerrado_por
     WHERE true ${filtro} ORDER BY COALESCE(t.cerrado_en, t.abierto_en) DESC LIMIT 60`, params);
  res.json(rows);
}));

r.get('/turnos/:id', requiereRol('admin'), h(async (req, res) => {
  const { rows: [turno] } = await pool.query('SELECT * FROM turnos_caja WHERE id = $1', [req.params.id]);
  if (!turno) throw new ErrorNegocio('No existe', 404);
  if (!puedeVerNegocio(req.usuario, turno.negocio_id)) throw new ErrorNegocio('Sin acceso', 403);
  const [resumen, gastos] = await Promise.all([
    resumenTurno(pool, turno),
    pool.query(`SELECT id, monto::float AS monto, descripcion, creado_en FROM gastos_caja WHERE turno_caja_id = $1 AND NOT anulado ORDER BY creado_en`, [turno.id]),
  ]);
  res.json({
    turno: {
      id: turno.id, negocio_id: turno.negocio_id, estado: turno.estado, abierto_en: turno.abierto_en, cerrado_en: turno.cerrado_en,
      base_inicial: Number(turno.base_inicial), efectivo_contado: turno.efectivo_contado === null ? null : Number(turno.efectivo_contado),
      efectivo_esperado: turno.efectivo_esperado === null ? null : Number(turno.efectivo_esperado),
      efectivo_entregado: turno.efectivo_entregado === null ? null : Number(turno.efectivo_entregado),
      notas_cierre: turno.notas_cierre,
    },
    resumen, gastos: gastos.rows, vacio: turno.estado !== 'abierto' && cierreVacio(resumen),
  });
}));

// Los celulares con la versión anterior todavía tienen el botón "Recibí".
r.post('/turnos/:id/recibir', requiereRol('admin'), h(async (req, res) => {
  await transaccion(async db => {
    const { rows: [turno] } = await db.query('SELECT * FROM turnos_caja WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!turno) throw new ErrorNegocio('No existe', 404);
    if (turno.estado === 'recibido') return res.json({ ok: true, ya_recibido: true });
    if (turno.estado !== 'cerrado') throw new ErrorNegocio('Primero hay que cerrar la caja');
    if (await registrarCierre(db, turno, await resumenTurno(db, turno)) === null) throw new ErrorNegocio('Falta la cuenta de Efectivo');
    res.json({ ok: true });
  });
}));

module.exports = r;
module.exports.resumenTurno = resumenTurno;
module.exports.registrarCierresPendientes = registrarCierresPendientes;
