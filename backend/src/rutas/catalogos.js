// Datos base que la app descarga al iniciar y guarda para usar sin conexión.
const express = require('express');
const { pool } = require('../db');
const { autenticar, requiereRol } = require('../middleware/auth');

const r = express.Router();
r.use(autenticar);

r.get('/negocios', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM negocios WHERE activo = true ORDER BY id');
  res.json(req.usuario.rol === 'admin' || !req.usuario.negocio_id
    ? rows
    : rows.filter(n => n.id === Number(req.usuario.negocio_id)).map(({ metas, ...n }) => n)); // las metas son solo de Yoni
});

r.post('/negocios', requiereRol('admin'), async (req, res) => {
  const { nombre, tipo, color, base_caja_sugerida } = req.body || {};
  if (!nombre || !tipo) return res.status(400).json({ error: 'Nombre y tipo son obligatorios' });
  const { rows } = await pool.query(
    `INSERT INTO negocios (nombre, tipo, color, base_caja_sugerida) VALUES ($1, $2, COALESCE($3, '#6b5cff'), COALESCE($4, 0)) RETURNING *`,
    [nombre, tipo, color, base_caja_sugerida]
  );
  res.status(201).json(rows[0]);
});

// Ajustes del negocio que Yoni puede cambiar: pedidos por QR y llamar al mesero.
r.patch('/negocios/:id', requiereRol('admin'), async (req, res) => {
  const { pedidos_qr, llamar_qr } = req.body || {};
  if (typeof pedidos_qr !== 'boolean' && typeof llamar_qr !== 'boolean') return res.status(400).json({ error: 'Nada que cambiar' });
  const { rows } = await pool.query(
    'UPDATE negocios SET pedidos_qr = COALESCE($2, pedidos_qr), llamar_qr = COALESCE($3, llamar_qr) WHERE id = $1 RETURNING *',
    [req.params.id, typeof pedidos_qr === 'boolean' ? pedidos_qr : null, typeof llamar_qr === 'boolean' ? llamar_qr : null]);
  if (!rows[0]) return res.status(404).json({ error: 'No existe' });
  res.json(rows[0]);
});

r.get('/cuentas', async (_req, res) => {
  const { rows } = await pool.query('SELECT * FROM cuentas_dinero WHERE activo = true ORDER BY orden, id');
  res.json(rows);
});

r.get('/categorias', async (_req, res) => {
  const { rows } = await pool.query('SELECT * FROM categorias_movimiento WHERE activo = true ORDER BY tipo, orden, nombre');
  res.json(rows);
});

r.post('/categorias', requiereRol('admin'), async (req, res) => {
  const { nombre, tipo } = req.body || {};
  if (!nombre || !['ingreso', 'egreso'].includes(tipo)) return res.status(400).json({ error: 'Nombre y tipo válidos' });
  const { rows } = await pool.query(
    `INSERT INTO categorias_movimiento (nombre, tipo, orden) VALUES ($1, $2, 50)
     ON CONFLICT (nombre, tipo) DO UPDATE SET activo = true RETURNING *`,
    [nombre.trim(), tipo]
  );
  res.status(201).json(rows[0]);
});

module.exports = r;
