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
    : rows.filter(n => n.id === Number(req.usuario.negocio_id)));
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

r.get('/cuentas', requiereRol('admin'), async (_req, res) => {
  const { rows } = await pool.query('SELECT * FROM cuentas_dinero WHERE activo = true ORDER BY orden, id');
  res.json(rows);
});

r.get('/categorias', requiereRol('admin'), async (_req, res) => {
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
