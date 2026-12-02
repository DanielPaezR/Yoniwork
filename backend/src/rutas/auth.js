const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { firmar, autenticar, requiereRol } = require('../middleware/auth');

const r = express.Router();

r.post('/login', async (req, res) => {
  const { usuario, password } = req.body || {};
  if (!usuario || !password) return res.status(400).json({ error: 'Escribe usuario y contraseña' });
  const { rows } = await pool.query(
    'SELECT * FROM usuarios WHERE usuario = $1 AND activo = true', [String(usuario).trim().toLowerCase()]
  );
  const u = rows[0];
  if (!u || !(await bcrypt.compare(password, u.password_hash))) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }
  res.json({ token: firmar(u), usuario: { id: u.id, nombre: u.nombre, rol: u.rol, negocio_id: u.negocio_id } });
});

r.get('/yo', autenticar, (req, res) => res.json(req.usuario));

// Gestión de usuarios (solo admin)
r.get('/usuarios', autenticar, requiereRol('admin'), async (_req, res) => {
  const { rows } = await pool.query(
    'SELECT id, nombre, usuario, rol, negocio_id, activo FROM usuarios ORDER BY activo DESC, nombre'
  );
  res.json(rows);
});

r.post('/usuarios', autenticar, requiereRol('admin'), async (req, res) => {
  const { nombre, usuario, password, rol, negocio_id } = req.body || {};
  if (!nombre || !usuario || !password || !rol) return res.status(400).json({ error: 'Faltan datos' });
  if (String(password).length < 6) return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });
  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      `INSERT INTO usuarios (nombre, usuario, password_hash, rol, negocio_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, nombre, usuario, rol, negocio_id, activo`,
      [nombre, String(usuario).trim().toLowerCase(), hash, rol, rol === 'admin' ? null : negocio_id || null]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ese usuario ya existe' });
    throw e;
  }
});

module.exports = r;
