// Lista compartida por enlace (sin usuario ni clave): quienes están en la
// actividad ven lo que falta y piden cosas; a Yoni le llega notificación.
// Si él lo permite (permiso 'marcar'), el encargado de la actividad también
// marca lo que va consiguiendo.
const express = require('express');
const { pool } = require('../db');
const { avisar } = require('../helpers/notificaciones');

const r = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const recientes = new Map();
function permitido(clave, maximo, ventanaMs) {
  const ahora = Date.now();
  const l = (recientes.get(clave) || []).filter(t => ahora - t < ventanaMs);
  if (l.length >= maximo) { recientes.set(clave, l); return false; }
  l.push(ahora); recientes.set(clave, l);
  if (recientes.size > 5000) recientes.clear();
  return true;
}

async function listaPorToken(token) {
  if (typeof token !== 'string' || !/^[0-9a-z]{16,40}$/i.test(token)) return null;
  const { rows: [l] } = await pool.query(
    `SELECT l.id, l.usuario_id, l.titulo, l.emoji, l.permiso, u.nombre AS de,
            to_char(COALESCE(c.fecha, l.fecha), 'YYYY-MM-DD') AS fecha, to_char(c.hora_inicio, 'HH24:MI') AS hora, c.lugar
     FROM listas l JOIN usuarios u ON u.id = l.usuario_id LEFT JOIN compromisos c ON c.id = l.compromiso_id AND c.activo
     WHERE l.token = $1 AND l.activo AND NOT l.archivada`, [token]);
  return l || null;
}
const nombreDe = n => String(n || '').trim().replace(/\s+/g, ' ').slice(0, 60);
const NO_ESTA = { error: 'Esta lista ya no está disponible. Pídele el enlace nuevo a quien te la compartió.' };

r.get('/lista/:token', async (req, res) => {
  const l = await listaPorToken(req.params.token);
  if (!l) return res.status(404).json(NO_ESTA);
  const { rows: items } = await pool.query(
    `SELECT id, texto, hecho, pedido_por, hecho_por FROM lista_items WHERE lista_id = $1 AND activo ORDER BY hecho, orden, id`, [l.id]);
  res.set('Cache-Control', 'no-store').json({
    titulo: l.titulo, emoji: l.emoji, fecha: l.fecha, hora: l.hora, lugar: l.lugar, permiso: l.permiso,
    de: l.de.split(' ')[0], items,
  });
});

r.post('/lista/:token/pedir', async (req, res) => {
  const l = await listaPorToken(req.params.token);
  if (!l) return res.status(404).json(NO_ESTA);
  const b = req.body || {};
  const texto = String(b.texto || '').trim().slice(0, 200);
  const nombre = nombreDe(b.nombre);
  if (!nombre) return res.status(400).json({ error: 'Escribe tu nombre' });
  if (!texto) return res.status(400).json({ error: 'Escribe qué hace falta' });
  const uuid = UUID_RE.test(b.client_uuid || '') ? b.client_uuid : null;
  if (uuid) {
    const { rows: [ya] } = await pool.query('SELECT id FROM lista_items WHERE client_uuid = $1', [uuid]);
    if (ya) return res.json({ id: ya.id });
  }
  if (!permitido(`${req.params.token}|${req.ip}`, 20, 10 * 60000)) {
    return res.status(429).json({ error: 'Ya pediste muchas cosas seguidas. Espera unos minutos.' });
  }
  const { rows: [i] } = await pool.query(
    `INSERT INTO lista_items (lista_id, texto, client_uuid, pedido_por, visto, orden)
     VALUES ($1, $2, $3, $4, false, (SELECT COALESCE(MAX(orden), 0) + 1 FROM lista_items WHERE lista_id = $1)) RETURNING id`,
    [l.id, texto, uuid, nombre]);
  await pool.query('UPDATE listas SET actualizado_en = now() WHERE id = $1', [l.id]);
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM lista_items WHERE lista_id = $1 AND activo AND NOT visto', [l.id]);
  avisar({ usuarios: [l.usuario_id] }, {
    titulo: `🙋 ${nombre} pide para ${l.titulo}`,
    cuerpo: n > 1 ? `${texto} (y ${n - 1} más sin ver)` : texto,
    url: `/agenda?lista=${l.id}`, etiqueta: `lista-pide-${l.id}`, urgente: true,
  });
  res.status(201).json({ id: i.id });
});

r.patch('/lista/:token/items/:id', async (req, res) => {
  const l = await listaPorToken(req.params.token);
  if (!l) return res.status(404).json(NO_ESTA);
  if (l.permiso !== 'marcar') return res.status(403).json({ error: 'Esta lista es solo para pedir cosas' });
  const nombre = nombreDe(req.body?.nombre);
  if (!nombre) return res.status(400).json({ error: 'Escribe tu nombre' });
  const hecho = Boolean(req.body?.hecho);
  const { rowCount } = await pool.query(
    `UPDATE lista_items SET hecho = $3, hecho_en = ${hecho ? 'now()' : 'NULL'}, hecho_por = ${hecho ? '$4' : 'NULL'}
     WHERE id = $1 AND lista_id = $2 AND activo`, hecho ? [Number(req.params.id) || 0, l.id, hecho, nombre] : [Number(req.params.id) || 0, l.id, hecho]);
  if (!rowCount) return res.status(404).json({ error: 'Eso ya no está en la lista' });
  // Cuando queda todo listo, le avisa a Yoni.
  const { rows: [x] } = await pool.query(
    'SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE hecho)::int AS hechas FROM lista_items WHERE lista_id = $1 AND activo', [l.id]);
  if (hecho && x.total > 0 && x.total === x.hechas) {
    avisar({ usuarios: [l.usuario_id] }, { titulo: `🎉 ${l.titulo}: todo listo`, cuerpo: `${nombre} marcó lo último que faltaba.`, url: `/agenda?lista=${l.id}`, etiqueta: `lista-pide-${l.id}` });
  }
  res.json({ ok: true });
});

module.exports = r;
