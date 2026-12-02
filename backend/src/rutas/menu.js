// Menú (categorías y platos) y mesas (zonas y mesas) de cada negocio.
// Yoni administra todo; el encargado puede marcar un plato como agotado.
const express = require('express');
const { pool } = require('../db');
const { autenticar, requiereRol, puedeVerNegocio } = require('../middleware/auth');

const r = express.Router();
r.use(autenticar);

function negocioDe(req, res) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  if (!id) { res.status(400).json({ error: 'Elige el negocio' }); return null; }
  if (!puedeVerNegocio(req.usuario, id)) { res.status(403).json({ error: 'No tienes acceso a este negocio' }); return null; }
  return id;
}

// Actualiza solo los campos permitidos que vengan en el cuerpo.
async function actualizar(tabla, id, cuerpo, permitidos, extraWhere = '', extraParams = []) {
  const campos = permitidos.filter(c => cuerpo[c] !== undefined);
  if (!campos.length) return null;
  const params = campos.map(c => (cuerpo[c] === '' ? null : cuerpo[c]));
  const sets = campos.map((c, i) => `${c} = $${i + 1}`).join(', ');
  params.push(id, ...extraParams);
  const { rows } = await pool.query(
    `UPDATE ${tabla} SET ${sets} WHERE id = $${campos.length + 1} ${extraWhere} RETURNING *`, params
  );
  return rows[0];
}

// ---------- menú ----------
r.get('/menu', async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const [cats, items] = await Promise.all([
    pool.query('SELECT * FROM menu_categorias WHERE negocio_id = $1 AND activo ORDER BY orden, nombre', [negocioId]),
    pool.query(
      `SELECT id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible, visible_publico, orden
       FROM menu_items WHERE negocio_id = $1 AND activo ORDER BY orden, nombre`, [negocioId]),
  ]);
  res.json({ categorias: cats.rows, items: items.rows });
});

r.post('/menu/categorias', requiereRol('admin'), async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const { nombre, destino } = req.body || {};
  if (!nombre?.trim()) return res.status(400).json({ error: 'Escribe el nombre' });
  const { rows } = await pool.query(
    `INSERT INTO menu_categorias (negocio_id, nombre, destino, orden)
     VALUES ($1, $2, $3, (SELECT COALESCE(MAX(orden), 0) + 1 FROM menu_categorias WHERE negocio_id = $1)) RETURNING *`,
    [negocioId, nombre.trim(), destino === 'barra' ? 'barra' : 'cocina']
  );
  res.status(201).json(rows[0]);
});

r.put('/menu/categorias/:id', requiereRol('admin'), async (req, res) => {
  const fila = await actualizar('menu_categorias', req.params.id, req.body || {}, ['nombre', 'destino', 'orden', 'activo']);
  fila ? res.json(fila) : res.status(404).json({ error: 'No existe' });
});

r.post('/menu/items', requiereRol('admin'), async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const { nombre, precio, categoria_id, descripcion } = req.body || {};
  if (!nombre?.trim()) return res.status(400).json({ error: 'Escribe el nombre' });
  if (!(Number(precio) >= 0)) return res.status(400).json({ error: 'Precio inválido' });
  const { rows } = await pool.query(
    `INSERT INTO menu_items (negocio_id, categoria_id, nombre, precio, descripcion)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible, visible_publico, orden`,
    [negocioId, categoria_id || null, nombre.trim(), Number(precio), descripcion?.trim() || null]
  );
  res.status(201).json(rows[0]);
});

r.put('/menu/items/:id', async (req, res) => {
  // El encargado solo puede marcar agotado / disponible en su negocio.
  const esAdmin = req.usuario.rol === 'admin';
  const permitidos = esAdmin
    ? ['nombre', 'precio', 'categoria_id', 'descripcion', 'disponible', 'visible_publico', 'orden', 'activo']
    : ['disponible'];
  const fila = esAdmin
    ? await actualizar('menu_items', req.params.id, req.body || {}, permitidos)
    : await actualizar('menu_items', req.params.id, req.body || {}, permitidos, 'AND negocio_id = $3', [req.usuario.negocio_id]);
  fila ? res.json({ ...fila, precio: Number(fila.precio) }) : res.status(404).json({ error: 'No existe' });
});

// ---------- fotos de los platos ----------
// La app manda la foto ya achicada (JPEG de ~800 px) como "data:image/...;base64,".
const TIPOS_FOTO = ['image/jpeg', 'image/webp', 'image/png'];
const SELECT_ITEM = 'id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible, visible_publico, orden';

r.put('/menu/items/:id/foto', requiereRol('admin'), async (req, res) => {
  const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.imagen || '');
  if (!m || !TIPOS_FOTO.includes(m[1])) return res.status(400).json({ error: 'La foto debe ser JPG, PNG o WebP' });
  const imagen = Buffer.from(m[2], 'base64');
  if (imagen.length > 700 * 1024) return res.status(413).json({ error: 'La foto es muy pesada' });
  const id = Number(req.params.id);
  const { rows } = await pool.query(
    `WITH f AS (
       INSERT INTO menu_fotos (item_id, imagen, tipo) SELECT id, $2, $3 FROM menu_items WHERE id = $1
       ON CONFLICT (item_id) DO UPDATE SET imagen = EXCLUDED.imagen, tipo = EXCLUDED.tipo, actualizado_en = now()
       RETURNING item_id, actualizado_en)
     UPDATE menu_items i SET foto_url = '/api/publico/fotos/' || f.item_id || '?v=' || floor(extract(epoch FROM f.actualizado_en))::bigint
     FROM f WHERE i.id = f.item_id
     RETURNING i.id, i.categoria_id, i.nombre, i.descripcion, i.precio::float AS precio, i.foto_url, i.disponible, i.visible_publico, i.orden`,
    [id, imagen, m[1]]
  );
  rows[0] ? res.json(rows[0]) : res.status(404).json({ error: 'No existe' });
});

r.delete('/menu/items/:id/foto', requiereRol('admin'), async (req, res) => {
  await pool.query('DELETE FROM menu_fotos WHERE item_id = $1', [req.params.id]);
  const { rows } = await pool.query(`UPDATE menu_items SET foto_url = NULL WHERE id = $1 RETURNING ${SELECT_ITEM}`, [req.params.id]);
  rows[0] ? res.json(rows[0]) : res.status(404).json({ error: 'No existe' });
});

// ---------- zonas y mesas ----------
r.get('/mesas', async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const [zonas, mesas] = await Promise.all([
    pool.query('SELECT id, nombre, consumo_minimo::float AS consumo_minimo, color, orden FROM zonas WHERE negocio_id = $1 AND activo ORDER BY orden, nombre', [negocioId]),
    pool.query('SELECT id, nombre, zona_id, capacidad, qr_token FROM mesas WHERE negocio_id = $1 AND activo ORDER BY length(nombre), nombre', [negocioId]),
  ]);
  res.json({ zonas: zonas.rows, mesas: mesas.rows });
});

r.post('/zonas', requiereRol('admin'), async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const { nombre, consumo_minimo, color } = req.body || {};
  if (!nombre?.trim()) return res.status(400).json({ error: 'Escribe el nombre' });
  try {
    const { rows } = await pool.query(
      `INSERT INTO zonas (negocio_id, nombre, consumo_minimo, color, orden)
       VALUES ($1, $2, $3, COALESCE($4, '#a35cff'), (SELECT COALESCE(MAX(orden), 0) + 1 FROM zonas WHERE negocio_id = $1))
       RETURNING id, nombre, consumo_minimo::float AS consumo_minimo, color, orden`,
      [negocioId, nombre.trim(), Number(consumo_minimo) || 0, color]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya hay una zona con ese nombre' });
    throw e;
  }
});

r.put('/zonas/:id', requiereRol('admin'), async (req, res) => {
  const fila = await actualizar('zonas', req.params.id, req.body || {}, ['nombre', 'consumo_minimo', 'color', 'orden', 'activo']);
  fila ? res.json(fila) : res.status(404).json({ error: 'No existe' });
});

// Crea una mesa o varias seguidas ("1" a "12") de una vez.
r.post('/mesas', requiereRol('admin'), async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const { nombre, zona_id, capacidad, desde, hasta, prefijo } = req.body || {};
  const nombres = [];
  if (desde !== undefined && hasta !== undefined) {
    const a = Number(desde), b = Number(hasta);
    if (!(a > 0 && b >= a && b - a < 100)) return res.status(400).json({ error: 'Rango inválido' });
    for (let i = a; i <= b; i++) nombres.push(`${prefijo || ''}${i}`);
  } else if (nombre?.trim()) {
    nombres.push(nombre.trim());
  } else {
    return res.status(400).json({ error: 'Escribe el nombre de la mesa' });
  }
  const { rows } = await pool.query(
    `INSERT INTO mesas (negocio_id, nombre, zona_id, capacidad)
     SELECT $1, n, $3, $4 FROM unnest($2::text[]) AS n
     RETURNING id, nombre, zona_id, capacidad, qr_token`,
    [negocioId, nombres, zona_id || null, capacidad || null]
  );
  res.status(201).json(rows);
});

r.put('/mesas/:id', requiereRol('admin'), async (req, res) => {
  const fila = await actualizar('mesas', req.params.id, req.body || {}, ['nombre', 'zona_id', 'capacidad', 'activo']);
  fila ? res.json(fila) : res.status(404).json({ error: 'No existe' });
});

module.exports = r;
