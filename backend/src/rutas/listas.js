// Listas de Yoni: cosas por conseguir o por hacer, separadas por actividad
// ("Quince de Valentina", "Matrimonio de los Gómez"…). Cada lista puede ir
// enlazada a un compromiso de la agenda. Todo admite client_uuid para que se
// pueda crear y marcar sin señal.
const express = require('express');
const crypto = require('crypto');
const { pool } = require('../db');
const { autenticar, requiereRol } = require('../middleware/auth');

const r = express.Router();
r.use(autenticar);
r.use('/listas', requiereRol('admin'));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const porRef = ref => (UUID_RE.test(ref) ? ['client_uuid', ref] : ['id', Number(ref) || 0]);
const uuidDe = b => (UUID_RE.test(b?.client_uuid || '') ? b.client_uuid : null);

async function listaDe(usuarioId, ref) {
  const [col, val] = porRef(String(ref));
  const { rows: [l] } = await pool.query(`SELECT id FROM listas WHERE ${col} = $1 AND usuario_id = $2 AND activo`, [val, usuarioId]);
  return l?.id || null;
}

// El compromiso se puede dar por id o por el uuid con que se creó sin señal.
async function compromisoDe(usuarioId, ref) {
  if (ref === null || ref === '') return null;
  const [col, val] = porRef(String(ref));
  const { rows: [c] } = await pool.query(`SELECT id FROM compromisos WHERE ${col} = $1 AND usuario_id = $2 AND activo`, [val, usuarioId]);
  return c?.id || null;
}

async function limpiar(b, nuevo, usuarioId) {
  const c = {};
  if (nuevo || b.titulo !== undefined) {
    const t = String(b.titulo || '').trim();
    if (!t) return { error: 'Escribe el nombre de la lista' };
    c.titulo = t.slice(0, 120);
  }
  if (b.emoji !== undefined) c.emoji = b.emoji ? String(b.emoji).slice(0, 16) : null;
  if (b.fecha !== undefined) {
    if (b.fecha && !FECHA_RE.test(b.fecha)) return { error: 'Fecha inválida' };
    c.fecha = b.fecha || null;
  }
  if (b.compromiso_ref !== undefined) c.compromiso_id = await compromisoDe(usuarioId, b.compromiso_ref);
  if (b.archivada !== undefined) c.archivada = Boolean(b.archivada);
  return c;
}

async function todas(usuarioId) {
  const { rows: listas } = await pool.query(
    `SELECT l.id, l.client_uuid, l.titulo, l.emoji, to_char(l.fecha, 'YYYY-MM-DD') AS fecha, l.archivada, l.token, l.permiso,
            l.compromiso_id, c.client_uuid AS compromiso_uuid, c.titulo AS compromiso_titulo,
            to_char(c.fecha, 'YYYY-MM-DD') AS compromiso_fecha, to_char(c.hora_inicio, 'HH24:MI') AS compromiso_hora
     FROM listas l LEFT JOIN compromisos c ON c.id = l.compromiso_id AND c.activo
     WHERE l.usuario_id = $1 AND l.activo ORDER BY l.archivada, COALESCE(c.fecha, l.fecha) NULLS LAST, l.id DESC`, [usuarioId]);
  const { rows: items } = await pool.query(
    `SELECT i.id, i.client_uuid, i.lista_id, i.texto, i.hecho, i.orden, i.pedido_por, i.hecho_por, i.visto FROM lista_items i
     JOIN listas l ON l.id = i.lista_id WHERE l.usuario_id = $1 AND l.activo AND i.activo ORDER BY i.orden, i.id`, [usuarioId]);
  return listas.map(l => ({ ...l, items: items.filter(i => i.lista_id === l.id) }));
}

r.get('/listas', async (req, res) => res.json(await todas(req.usuario.id)));

// Nueva lista. items: ["texto", …] para empezarla ya llena (ej. al copiar otra).
r.post('/listas', async (req, res) => {
  const b = req.body || {};
  const c = await limpiar(b, true, req.usuario.id);
  if (c.error) return res.status(400).json({ error: c.error });
  const uuid = uuidDe(b);
  if (uuid) {
    const { rows: [ya] } = await pool.query('SELECT id FROM listas WHERE client_uuid = $1', [uuid]);
    if (ya) return res.json({ id: ya.id });
  }
  const { rows: [l] } = await pool.query(
    `INSERT INTO listas (usuario_id, titulo, emoji, fecha, compromiso_id, client_uuid) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [req.usuario.id, c.titulo, c.emoji ?? null, c.fecha ?? null, c.compromiso_id ?? null, uuid]);
  // Cada cosa puede venir como texto o como { texto, client_uuid, hecho }.
  const cosas = (Array.isArray(b.items) ? b.items : []).map(x => (typeof x === 'object' && x ? x : { texto: x }))
    .map(x => ({ texto: String(x.texto || '').trim().slice(0, 200), uuid: uuidDe(x), hecho: Boolean(x.hecho) })).filter(x => x.texto).slice(0, 300);
  for (const [i, x] of cosas.entries()) {
    await pool.query(`INSERT INTO lista_items (lista_id, texto, orden, client_uuid, hecho, hecho_en)
      VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 THEN now() END) ON CONFLICT (client_uuid) DO NOTHING`, [l.id, x.texto, i + 1, x.uuid, x.hecho]);
  }
  res.status(201).json({ id: l.id });
});

r.patch('/listas/:ref', async (req, res) => {
  const c = await limpiar(req.body || {}, false, req.usuario.id);
  if (c.error) return res.status(400).json({ error: c.error });
  const campos = Object.keys(c);
  if (!campos.length) return res.status(400).json({ error: 'Nada que cambiar' });
  const id = await listaDe(req.usuario.id, req.params.ref);
  if (!id) return res.status(404).json({ error: 'Esa lista ya no existe' });
  await pool.query(`UPDATE listas SET ${campos.map((k, i) => `${k} = $${i + 2}`).join(', ')}, actualizado_en = now() WHERE id = $1`,
    [id, ...campos.map(k => c[k])]);
  res.json({ id });
});

r.post('/listas/:ref/quitar', async (req, res) => {
  const id = await listaDe(req.usuario.id, req.params.ref);
  if (id) await pool.query('UPDATE listas SET activo = false WHERE id = $1', [id]);
  res.json({ quitada: !!id });
});

// Desmarca todo: para volver a usar la misma lista (ej. lo de siempre para un evento).
r.post('/listas/:ref/reiniciar', async (req, res) => {
  const id = await listaDe(req.usuario.id, req.params.ref);
  if (!id) return res.status(404).json({ error: 'Esa lista ya no existe' });
  await pool.query('UPDATE lista_items SET hecho = false, hecho_en = NULL WHERE lista_id = $1 AND activo', [id]);
  res.json({ id });
});

// ---------- compartir ----------
// La app genera el token (así se puede compartir aunque no haya señal);
// si no llega uno válido, se genera aquí. { nuevo: true } cambia el enlace
// (el anterior deja de servir). permiso: 'pedir' o 'marcar'.
const TOKEN_RE = /^[0-9a-z]{16,40}$/i;
r.post('/listas/:ref/compartir', async (req, res) => {
  const b = req.body || {};
  const id = await listaDe(req.usuario.id, req.params.ref);
  if (!id) return res.status(404).json({ error: 'Esa lista ya no existe' });
  const { rows: [l] } = await pool.query('SELECT token, permiso FROM listas WHERE id = $1', [id]);
  const permiso = ['pedir', 'marcar'].includes(b.permiso) ? b.permiso : l.permiso;
  let token = l.token;
  if (!token || b.nuevo) token = TOKEN_RE.test(b.token || '') ? b.token : crypto.randomBytes(12).toString('hex');
  try {
    await pool.query('UPDATE listas SET token = $2, permiso = $3, actualizado_en = now() WHERE id = $1', [id, token, permiso]);
  } catch (e) {
    if (e.code !== '23505') throw e;
    token = crypto.randomBytes(12).toString('hex');
    await pool.query('UPDATE listas SET token = $2, permiso = $3 WHERE id = $1', [id, token, permiso]);
  }
  res.json({ token, permiso });
});

r.post('/listas/:ref/dejar-de-compartir', async (req, res) => {
  const id = await listaDe(req.usuario.id, req.params.ref);
  if (id) await pool.query('UPDATE listas SET token = NULL WHERE id = $1', [id]);
  res.json({ id });
});

// Ya vio lo que le pidieron.
r.post('/listas/:ref/visto', async (req, res) => {
  const id = await listaDe(req.usuario.id, req.params.ref);
  if (id) await pool.query('UPDATE lista_items SET visto = true WHERE lista_id = $1 AND NOT visto', [id]);
  res.json({ id });
});

// ---------- cosas de una lista ----------
r.post('/listas/:ref/items', async (req, res) => {
  const b = req.body || {};
  const texto = String(b.texto || '').trim().slice(0, 200);
  if (!texto) return res.status(400).json({ error: 'Escribe qué hay que hacer o conseguir' });
  const id = await listaDe(req.usuario.id, req.params.ref);
  if (!id) return res.status(404).json({ error: 'Esa lista ya no existe' });
  const uuid = uuidDe(b);
  if (uuid) {
    const { rows: [ya] } = await pool.query('SELECT id FROM lista_items WHERE client_uuid = $1', [uuid]);
    if (ya) return res.json({ id: ya.id });
  }
  const { rows: [i] } = await pool.query(
    `INSERT INTO lista_items (lista_id, texto, client_uuid, orden)
     VALUES ($1, $2, $3, (SELECT COALESCE(MAX(orden), 0) + 1 FROM lista_items WHERE lista_id = $1)) RETURNING id`, [id, texto, uuid]);
  await pool.query('UPDATE listas SET actualizado_en = now() WHERE id = $1', [id]);
  res.status(201).json({ id: i.id });
});

async function itemDe(usuarioId, ref) {
  const [col, val] = porRef(String(ref));
  const { rows: [i] } = await pool.query(
    `SELECT i.id FROM lista_items i JOIN listas l ON l.id = i.lista_id
     WHERE i.${col} = $1 AND l.usuario_id = $2 AND i.activo AND l.activo`, [val, usuarioId]);
  return i?.id || null;
}

r.patch('/listas/items/:ref', async (req, res) => {
  const b = req.body || {};
  const id = await itemDe(req.usuario.id, req.params.ref);
  if (!id) return res.status(404).json({ error: 'Eso ya no está en la lista' });
  if (b.texto !== undefined) {
    const t = String(b.texto || '').trim().slice(0, 200);
    if (!t) return res.status(400).json({ error: 'Escribe qué hay que hacer o conseguir' });
    await pool.query('UPDATE lista_items SET texto = $2 WHERE id = $1', [id, t]);
  }
  if (b.hecho !== undefined) {
    await pool.query(`UPDATE lista_items SET hecho = $2, hecho_en = ${b.hecho ? 'now()' : 'NULL'}, hecho_por = NULL, visto = true WHERE id = $1`, [id, Boolean(b.hecho)]);
  }
  res.json({ id });
});

r.post('/listas/items/:ref/quitar', async (req, res) => {
  const id = await itemDe(req.usuario.id, req.params.ref);
  if (id) await pool.query('UPDATE lista_items SET activo = false WHERE id = $1', [id]);
  res.json({ quitado: !!id });
});

module.exports = r;
