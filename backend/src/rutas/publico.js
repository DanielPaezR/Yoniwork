// Menú QR: lo que ve el cliente al escanear el código de su mesa. No pide
// login; el token del QR identifica la mesa. Si el negocio recibe pedidos
// por QR, el cliente puede pedir (llega "por confirmar" a la barra),
// llamar al mesero y pedir la cuenta.
const express = require('express');
const crypto = require('crypto');
const { pool, transaccion } = require('../db');

const { avisar } = require('../helpers/notificaciones');

const r = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Límite sencillo por mesa para que nadie llene la barra de pedidos.
const recientes = new Map();
function permitido(clave, maximo, ventanaMs) {
  const ahora = Date.now();
  const lista = (recientes.get(clave) || []).filter(t => ahora - t < ventanaMs);
  if (lista.length >= maximo) { recientes.set(clave, lista); return false; }
  lista.push(ahora);
  recientes.set(clave, lista);
  if (recientes.size > 5000) recientes.clear();
  return true;
}

// uuid estable para cada línea de un pedido (reenviar no lo duplica).
function uuidLinea(base, i) {
  const h = crypto.createHash('md5').update(`${base}:${i}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function mesaPorToken(db, token, bloquear = false) {
  if (typeof token !== 'string' || !/^[0-9a-z]{8,40}$/i.test(token)) return null;
  const { rows: [m] } = await db.query(
    `SELECT m.id, m.nombre, m.negocio_id, z.nombre AS zona, n.nombre AS negocio, n.tipo, n.color, n.pedidos_qr
     FROM mesas m JOIN negocios n ON n.id = m.negocio_id LEFT JOIN zonas z ON z.id = m.zona_id
     WHERE m.qr_token = $1 AND m.activo AND n.activo ${bloquear ? 'FOR UPDATE OF m' : ''}`, [token]);
  return m || null;
}

const turnoAbierto = async (db, negocioId) =>
  (await db.query(`SELECT id FROM turnos_caja WHERE negocio_id = $1 AND estado = 'abierto'`, [negocioId])).rows[0] || null;

async function cuentaDeMesa(db, mesaId) {
  const { rows: [c] } = await db.query(
    `SELECT id, anticipo::float AS anticipo, consumo_minimo::float AS consumo_minimo FROM cuentas_mesa
     WHERE mesa_id = $1 AND estado = 'abierta' ORDER BY id DESC LIMIT 1`, [mesaId]);
  if (!c) return null;
  const { rows: items } = await db.query(
    `SELECT nombre, precio::float AS precio, cantidad, estado, notas FROM cuenta_items
     WHERE cuenta_id = $1 AND estado <> 'anulado' ORDER BY id`, [c.id]);
  const total = items.filter(i => i.estado !== 'por_confirmar').reduce((a, i) => a + i.precio * i.cantidad, 0);
  return { items, total, anticipo: c.anticipo, consumo_minimo: c.consumo_minimo };
}

// Foto de un plato. La dirección lleva ?v= con la fecha de la foto, así que
// el celular puede guardarla para siempre: si la cambian, cambia la dirección.
r.get('/fotos/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(404).end();
  const { rows } = await pool.query('SELECT imagen, tipo FROM menu_fotos WHERE item_id = $1', [id]);
  if (!rows[0]) return res.status(404).end();
  res.set({ 'Content-Type': rows[0].tipo, 'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300' });
  res.send(rows[0].imagen);
});

r.get('/mesa/:token', async (req, res) => {
  const mesa = await mesaPorToken(pool, req.params.token);
  if (!mesa) return res.status(404).json({ error: 'Este código no corresponde a ninguna mesa' });
  const [cats, items, evento, turno] = await Promise.all([
    pool.query('SELECT id, nombre, destino FROM menu_categorias WHERE negocio_id = $1 AND activo ORDER BY orden, nombre', [mesa.negocio_id]),
    pool.query(
      `SELECT id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible
       FROM menu_items WHERE negocio_id = $1 AND activo AND visible_publico ORDER BY orden, nombre`, [mesa.negocio_id]),
    pool.query(
      `SELECT nombre, descripcion, cobra_cover, cover::float AS cover, to_char(hora, 'HH24:MI') AS hora FROM eventos
       WHERE negocio_id = $1 AND activo AND fecha = (now() AT TIME ZONE 'America/Bogota' - interval '6 hours')::date LIMIT 1`, [mesa.negocio_id]),
    turnoAbierto(pool, mesa.negocio_id),
  ]);
  const recibe = mesa.pedidos_qr && !!turno;
  res.set('Cache-Control', 'no-store').json({
    negocio: { nombre: mesa.negocio, tipo: mesa.tipo, color: mesa.color },
    mesa: { nombre: mesa.nombre, zona: mesa.zona },
    pedidos_qr: mesa.pedidos_qr,
    recibe_pedidos: recibe,
    evento: evento.rows[0] || null,
    categorias: cats.rows.filter(c => items.rows.some(i => i.categoria_id === c.id)),
    items: items.rows,
    cuenta: recibe ? await cuentaDeMesa(pool, mesa.id) : null,
  });
});

// items = [{ menu_item_id, cantidad, notas? }], client_uuid
r.post('/mesa/:token/pedido', async (req, res) => {
  const lineas = Array.isArray(req.body.items) ? req.body.items.slice(0, 20) : [];
  const base = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  if (!base) return res.status(400).json({ error: 'Pedido inválido' });
  if (!lineas.length) return res.status(400).json({ error: 'El pedido está vacío' });
  if (!permitido('p:' + req.params.token, 8, 10 * 60000)) {
    return res.status(429).json({ error: 'Muchos pedidos seguidos. Espera un momento o llama al mesero.' });
  }

  await transaccion(async db => {
    const mesa = await mesaPorToken(db, req.params.token, true);
    if (!mesa) return res.status(404).json({ error: 'Mesa no encontrada' });
    if (!mesa.pedidos_qr) return res.status(400).json({ error: 'Aquí se pide directamente al mesero' });
    const turno = await turnoAbierto(db, mesa.negocio_id);
    if (!turno) return res.status(400).json({ error: 'Todavía no estamos recibiendo pedidos' });

    // ¿Ya llegó este mismo pedido? (reenvío)
    const { rows: [ya] } = await db.query('SELECT 1 FROM cuenta_items WHERE client_uuid = $1', [uuidLinea(base, 0)]);
    if (ya) return res.json({ ok: true, duplicado: true });

    const { rows: platos } = await db.query(
      `SELECT id, nombre, precio FROM menu_items WHERE negocio_id = $1 AND activo AND visible_publico AND disponible AND id = ANY($2::int[])`,
      [mesa.negocio_id, lineas.map(l => Number(l.menu_item_id) || 0)]);
    const validas = lineas
      .map(l => ({ ...l, plato: platos.find(p => p.id === Number(l.menu_item_id)), cantidad: Math.min(20, Math.max(1, Math.floor(Number(l.cantidad) || 1))) }))
      .filter(l => l.plato);
    if (!validas.length) return res.status(400).json({ error: 'Lo que pediste ya no está disponible' });

    let { rows: [cuenta] } = await db.query(
      `SELECT id FROM cuentas_mesa WHERE mesa_id = $1 AND estado = 'abierta' ORDER BY id DESC LIMIT 1`, [mesa.id]);
    if (!cuenta) {
      ({ rows: [cuenta] } = await db.query(
        `INSERT INTO cuentas_mesa (negocio_id, turno_caja_id, mesa_id) VALUES ($1, $2, $3) RETURNING id`,
        [mesa.negocio_id, turno.id, mesa.id]));
    }
    for (const [i, l] of validas.entries()) {
      await db.query(
        `INSERT INTO cuenta_items (cuenta_id, menu_item_id, nombre, precio, cantidad, notas, estado, origen, client_uuid)
         VALUES ($1, $2, $3, $4, $5, $6, 'por_confirmar', 'qr', $7)`,
        [cuenta.id, l.plato.id, l.plato.nombre, l.plato.precio, l.cantidad,
         typeof l.notas === 'string' && l.notas.trim() ? l.notas.trim().slice(0, 200) : null, uuidLinea(base, i)]);
    }
    avisar({ negocio: mesa.negocio_id }, {
      titulo: `Mesa ${mesa.nombre} pidió por QR`,
      cuerpo: validas.map(l => `${l.cantidad}× ${l.plato.nombre}`).join(', ') + '. Confírmalo en Pedidos.',
      url: '/barra', etiqueta: `qr-${mesa.id}`, urgente: true, ttl: 1800,
    });
    res.status(201).json({ ok: true, lineas: validas.length, omitidas: lineas.length - validas.length });
  });
});

r.post('/mesa/:token/llamar', async (req, res) => {
  const motivo = req.body.motivo === 'cuenta' ? 'cuenta' : 'mesero';
  const mesa = await mesaPorToken(pool, req.params.token);
  if (!mesa) return res.status(404).json({ error: 'Mesa no encontrada' });
  if (!mesa.pedidos_qr) return res.status(400).json({ error: 'Llama al mesero con la mano 🙂' });
  if (!permitido('l:' + req.params.token, 6, 10 * 60000)) return res.status(429).json({ error: 'Ya avisamos, ya vamos 🙏' });
  const { rows: [ya] } = await pool.query(
    `SELECT id FROM llamados WHERE mesa_id = $1 AND motivo = $2 AND atendido_en IS NULL`, [mesa.id, motivo]);
  if (!ya) {
    await pool.query('INSERT INTO llamados (negocio_id, mesa_id, motivo) VALUES ($1, $2, $3)', [mesa.negocio_id, mesa.id, motivo]);
    avisar({ negocio: mesa.negocio_id }, {
      titulo: motivo === 'cuenta' ? `Mesa ${mesa.nombre} pide la cuenta` : `Mesa ${mesa.nombre} llama al mesero`,
      cuerpo: mesa.zona ? `Zona ${mesa.zona}` : '', url: '/barra', etiqueta: `llamado-${mesa.id}`, urgente: true, ttl: 900,
    });
  }
  res.json({ ok: true });
});

module.exports = r;
