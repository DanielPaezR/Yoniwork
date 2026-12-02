// Agenda de Yoni: sus compromisos (reuniones, eventos, pagos, pendientes…)
// más lo que la app ya sabe y no se le puede pasar: los eventos de los
// negocios, los pagos a proveedores a crédito y los pagos de nómina.
const express = require('express');
const crypto = require('crypto');
const { pool } = require('../db');
const { autenticar, requiereRol } = require('../middleware/auth');
const { hoyColombia, masDias, finDeMes } = require('../helpers/fechas');
const { calcularNomina } = require('./personal');

const r = express.Router();
r.use(autenticar);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const TIPOS = ['reunion', 'evento', 'pago', 'pendiente', 'otro'];
const COLS = `c.id, c.client_uuid, c.tipo, c.titulo, to_char(c.fecha, 'YYYY-MM-DD') AS fecha,
  to_char(c.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(c.hora_fin, 'HH24:MI') AS hora_fin,
  c.lugar, c.notas, c.monto::float AS monto, c.negocio_id, c.recordar_min, c.hecho, c.serie_uuid`;

// Un compromiso se busca por id o por el client_uuid con que se creó
// (si se creó sin señal, la app todavía no conoce su id).
const porRef = ref => (UUID_RE.test(ref) ? ['client_uuid', ref] : ['id', Number(ref) || 0]);

// Valida y limpia los campos que llegan; devuelve { error } o los campos.
function limpiar(b, nuevo) {
  const c = {};
  if (nuevo || b.titulo !== undefined) {
    const t = String(b.titulo || '').trim();
    if (!t) return { error: 'Escribe qué es' };
    c.titulo = t.slice(0, 120);
  }
  if (nuevo || b.tipo !== undefined) {
    if (!TIPOS.includes(b.tipo || 'reunion')) return { error: 'Tipo inválido' };
    c.tipo = b.tipo || 'reunion';
  }
  if (nuevo || b.fecha !== undefined) {
    if (!FECHA_RE.test(b.fecha || '')) return { error: 'Elige la fecha' };
    c.fecha = b.fecha;
  }
  for (const k of ['hora_inicio', 'hora_fin']) {
    if (b[k] === undefined) continue;
    if (b[k] === null || b[k] === '') c[k] = null;
    else if (HORA_RE.test(b[k])) c[k] = b[k];
    else return { error: 'Hora inválida' };
  }
  if (c.hora_inicio === null) c.hora_fin = null;
  for (const [k, max] of [['lugar', 160], ['notas', 2000]]) {
    if (b[k] !== undefined) c[k] = b[k] ? String(b[k]).trim().slice(0, max) || null : null;
  }
  if (b.monto !== undefined) {
    const m = b.monto === null || b.monto === '' ? null : Number(b.monto);
    if (m !== null && !(m >= 0)) return { error: 'Monto inválido' };
    c.monto = m;
  }
  if (b.negocio_id !== undefined) c.negocio_id = b.negocio_id ? Number(b.negocio_id) : null;
  if (b.recordar_min !== undefined) {
    const n = b.recordar_min === null || b.recordar_min === '' ? null : Number(b.recordar_min);
    if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= 7 * 1440)) return { error: 'Recordatorio inválido' };
    c.recordar_min = n;
  }
  if (b.hecho !== undefined) c.hecho = Boolean(b.hecho);
  return c;
}

// Fechas de una serie que se repite: cada semana (12) o cada mes (12).
function fechasSerie(fecha, repetir) {
  if (repetir === 'semanal') return Array.from({ length: 12 }, (_, i) => masDias(fecha, 7 * i));
  if (repetir === 'mensual') {
    const dia = Number(fecha.slice(8));
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)) - 1 + i, 1));
      const base = d.toISOString().slice(0, 10);
      const ultimo = Number(finDeMes(base).slice(8));
      return base.slice(0, 8) + String(Math.min(dia, ultimo)).padStart(2, '0');
    });
  }
  return [fecha];
}

// ---------- lo que la app ya sabe ----------
const pesos = n => '$' + Math.round(n).toLocaleString('es-CO');

async function automaticos(desde, hasta) {
  const hoy = hoyColombia();
  const lista = [], atrasados = [];
  const [eventos, proveedores, nomina] = await Promise.all([
    pool.query(
      `SELECT e.id, e.nombre, to_char(e.fecha, 'YYYY-MM-DD') AS fecha, to_char(e.hora, 'HH24:MI') AS hora,
              e.cobra_cover, e.cover::float AS cover, n.id AS negocio_id, n.nombre AS negocio,
              (SELECT COUNT(*)::int FROM reservas x WHERE x.negocio_id = e.negocio_id AND x.fecha = e.fecha AND x.estado IN ('pendiente', 'confirmada')) AS reservas
       FROM eventos e JOIN negocios n ON n.id = e.negocio_id
       WHERE e.activo AND e.fecha BETWEEN $1 AND $2`, [desde, hasta]),
    pool.query(
      `SELECT to_char(p.fecha_limite_pago, 'YYYY-MM-DD') AS fecha, pr.nombre AS proveedor, n.id AS negocio_id, n.nombre AS negocio,
              SUM(p.total)::float AS total, COUNT(*)::int AS pedidos
       FROM pedidos_proveedor p JOIN proveedores pr ON pr.id = p.proveedor_id JOIN negocios n ON n.id = p.negocio_id
       WHERE p.estado = 'recibido' AND NOT p.pagado AND p.fecha_limite_pago IS NOT NULL
         AND (p.fecha_limite_pago BETWEEN $1 AND $2 OR p.fecha_limite_pago < $3)
       GROUP BY 1, 2, 3, 4`, [desde, hasta, hoy]),
    calcularNomina(pool, {}),
  ]);
  for (const e of eventos.rows) {
    lista.push({
      id: `evento-${e.id}`, auto: true, tipo: 'evento', titulo: e.nombre, fecha: e.fecha, hora_inicio: e.hora,
      negocio_id: e.negocio_id, detalle: [e.negocio, e.cobra_cover && `cover ${pesos(e.cover)}`, e.reservas && `${e.reservas} reserva${e.reservas === 1 ? '' : 's'}`].filter(Boolean).join(' · '),
      url: '/reservas',
    });
  }
  for (const p of proveedores.rows) {
    const x = {
      id: `proveedor-${p.negocio_id}-${p.proveedor}-${p.fecha}`, auto: true, tipo: 'pago', titulo: `Pagar a ${p.proveedor}`,
      fecha: p.fecha, monto: p.total, negocio_id: p.negocio_id,
      detalle: `${p.negocio} · ${p.pedidos} pedido${p.pedidos === 1 ? '' : 's'} a crédito`, url: '/proveedores',
    };
    if (p.fecha < hoy) atrasados.push(x);
    if (p.fecha >= desde && p.fecha <= hasta) lista.push(x);
  }
  for (const n of nomina) {
    if (!n.fecha_pago) continue;
    const x = {
      id: `nomina-${n.empleado_id}-${n.fecha_pago}`, auto: true, tipo: 'pago', titulo: `Pagarle a ${n.nombre.split(' ')[0]}`,
      fecha: n.fecha_pago, monto: n.monto, negocio_id: n.negocio_id,
      detalle: `${n.negocio} · ${n.cargo || 'nómina'} ${n.forma_pago}`, url: '/personal',
    };
    if (n.estado === 'vencido') atrasados.push(x);
    if (n.fecha_pago >= desde && n.fecha_pago <= hasta) lista.push(x);
  }
  return { lista, atrasados };
}

// ---------- rutas ----------
r.get('/agenda', requiereRol('admin'), async (req, res) => {
  const { desde, hasta } = req.query;
  if (!FECHA_RE.test(desde || '') || !FECHA_RE.test(hasta || '') || hasta < desde) return res.status(400).json({ error: 'Rango inválido' });
  const hoy = hoyColombia();
  const [propios, vencidos, auto] = await Promise.all([
    pool.query(`SELECT ${COLS} FROM compromisos c WHERE c.usuario_id = $1 AND c.activo AND c.fecha BETWEEN $2 AND $3
                ORDER BY c.fecha, c.hora_inicio NULLS FIRST, c.id`, [req.usuario.id, desde, hasta]),
    pool.query(`SELECT ${COLS} FROM compromisos c WHERE c.usuario_id = $1 AND c.activo AND NOT c.hecho
                AND c.tipo IN ('pago', 'pendiente') AND c.fecha < $2 ORDER BY c.fecha`, [req.usuario.id, hoy]),
    automaticos(desde, hasta),
  ]);
  res.json({
    hoy, compromisos: propios.rows, automaticos: auto.lista,
    atrasados: [...vencidos.rows, ...auto.atrasados].sort((a, b) => a.fecha.localeCompare(b.fecha)),
  });
});

r.post('/agenda', requiereRol('admin'), async (req, res) => {
  const b = req.body || {};
  const c = limpiar(b, true);
  if (c.error) return res.status(400).json({ error: c.error });
  const uuid = UUID_RE.test(b.client_uuid || '') ? b.client_uuid : null;
  if (uuid) {
    const { rows: [ya] } = await pool.query(`SELECT ${COLS} FROM compromisos c WHERE c.client_uuid = $1`, [uuid]);
    if (ya) return res.json(ya);
  }
  const fechas = fechasSerie(c.fecha, b.repetir);
  const serie = fechas.length > 1 ? crypto.randomUUID() : null;
  const creados = [];
  for (const [i, fecha] of fechas.entries()) {
    const { rows: [x] } = await pool.query(
      `INSERT INTO compromisos (usuario_id, tipo, titulo, fecha, hora_inicio, hora_fin, lugar, notas, monto, negocio_id, recordar_min, serie_uuid, client_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [req.usuario.id, c.tipo, c.titulo, fecha, c.hora_inicio ?? null, c.hora_fin ?? null, c.lugar ?? null, c.notas ?? null,
        c.monto ?? null, c.negocio_id ?? null, c.recordar_min ?? null, serie, i === 0 ? uuid : null]);
    creados.push(x.id);
  }
  const { rows: [primero] } = await pool.query(`SELECT ${COLS} FROM compromisos c WHERE c.id = $1`, [creados[0]]);
  res.status(201).json({ ...primero, repetidos: creados.length });
});

r.patch('/agenda/:ref', requiereRol('admin'), async (req, res) => {
  const c = limpiar(req.body || {}, false);
  if (c.error) return res.status(400).json({ error: c.error });
  const campos = Object.keys(c);
  if (!campos.length) return res.status(400).json({ error: 'Nada que cambiar' });
  const [col, val] = porRef(req.params.ref);
  const sets = campos.map((k, i) => `${k} = $${i + 3}`);
  if (c.hecho !== undefined) sets.push(`hecho_en = ${c.hecho ? 'now()' : 'NULL'}`);
  const { rows: [x] } = await pool.query(
    `UPDATE compromisos c SET ${sets.join(', ')}, actualizado_en = now()
     WHERE c.${col} = $1 AND c.usuario_id = $2 AND c.activo RETURNING ${COLS}`,
    [val, req.usuario.id, ...campos.map(k => c[k])]);
  x ? res.json(x) : res.status(404).json({ error: 'Ese compromiso ya no existe' });
});

// Quitar: { siguientes: true } quita también los que siguen en la serie.
r.post('/agenda/:ref/quitar', requiereRol('admin'), async (req, res) => {
  const [col, val] = porRef(req.params.ref);
  const { rows: [x] } = await pool.query(
    `SELECT id, serie_uuid, fecha FROM compromisos WHERE ${col} = $1 AND usuario_id = $2 AND activo`, [val, req.usuario.id]);
  if (!x) return res.json({ quitados: 0 });
  const { rowCount } = req.body?.siguientes && x.serie_uuid
    ? await pool.query('UPDATE compromisos SET activo = false WHERE serie_uuid = $1 AND fecha >= $2 AND activo', [x.serie_uuid, x.fecha])
    : await pool.query('UPDATE compromisos SET activo = false WHERE id = $1', [x.id]);
  res.json({ quitados: rowCount });
});

module.exports = r;
module.exports.automaticos = automaticos;
