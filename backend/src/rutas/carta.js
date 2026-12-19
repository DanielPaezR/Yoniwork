// Diseño de la carta pública: datos, portada y logo. Yoni en cualquier
// negocio; el encargado solo en el suyo.
const express = require('express');
const { pool } = require('../db');
const { autenticar, puedeVerNegocio } = require('../middleware/auth');
const { limpiarCarta, disenoCarta } = require('../helpers/carta');

const r = express.Router();
r.use('/carta', autenticar);

function negocioCarta(req, res, editar) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  const u = req.usuario;
  if (!id) { res.status(400).json({ error: 'Elige el negocio' }); return null; }
  const ok = editar ? u.rol === 'admin' || (u.rol === 'encargado' && Number(u.negocio_id) === id) : puedeVerNegocio(u, id);
  if (!ok) { res.status(403).json({ error: 'Solo puedes cambiar la carta de tu negocio' }); return null; }
  return id;
}

// Para "Ver la carta / copiar enlace" y para la página de diseño.
r.get('/carta', async (req, res) => {
  const id = negocioCarta(req, res, false); if (!id) return;
  const { rows: [n] } = await pool.query('SELECT id, nombre, tipo, color, domicilio_token FROM negocios WHERE id = $1', [id]);
  if (!n) return res.status(404).json({ error: 'No existe' });
  res.json({ negocio: n, carta: await disenoCarta(pool, id) });
});

r.put('/carta', async (req, res) => {
  const id = negocioCarta(req, res, true); if (!id) return;
  const c = limpiarCarta(req.body);
  await pool.query('UPDATE negocios SET carta = $1 WHERE id = $2', [JSON.stringify(c), id]);
  res.json(await disenoCarta(pool, id));
});

const TIPOS = ['portada', 'logo'];
r.put('/carta/imagen/:tipo', async (req, res) => {
  const id = negocioCarta(req, res, true); if (!id) return;
  if (!TIPOS.includes(req.params.tipo)) return res.status(404).json({ error: 'No existe' });
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.imagen || '');
  if (!m) return res.status(400).json({ error: 'La imagen debe ser JPG, PNG o WebP' });
  const imagen = Buffer.from(m[2], 'base64');
  if (imagen.length > 900 * 1024) return res.status(413).json({ error: 'La imagen es muy pesada' });
  await pool.query(
    `INSERT INTO negocio_imagenes (negocio_id, tipo, imagen, mime) VALUES ($1, $2, $3, $4)
     ON CONFLICT (negocio_id, tipo) DO UPDATE SET imagen = EXCLUDED.imagen, mime = EXCLUDED.mime, actualizado_en = now()`,
    [id, req.params.tipo, imagen, m[1]]);
  res.json(await disenoCarta(pool, id));
});

r.delete('/carta/imagen/:tipo', async (req, res) => {
  const id = negocioCarta(req, res, true); if (!id) return;
  await pool.query('DELETE FROM negocio_imagenes WHERE negocio_id = $1 AND tipo = $2', [id, req.params.tipo]);
  res.json(await disenoCarta(pool, id));
});

module.exports = r;
