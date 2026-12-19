const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { firmar, autenticar, requiereRol, olvidarUsuario } = require('../middleware/auth');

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
  res.json({ token: firmar(u), usuario: { id: u.id, nombre: u.nombre, rol: u.rol, negocio_id: u.negocio_id, usuario: u.usuario, clave_temporal: u.clave_temporal } });
});

r.get('/yo', autenticar, (req, res) => res.json(req.usuario));

// Gestión de usuarios (solo admin)
r.get('/usuarios', autenticar, requiereRol('admin'), async (_req, res) => {
  const { rows } = await pool.query(
    'SELECT id, nombre, usuario, rol, negocio_id, activo FROM usuarios WHERE borrado_en IS NULL ORDER BY activo DESC, nombre'
  );
  res.json(rows);
});

r.post('/usuarios', autenticar, requiereRol('admin'), async (req, res) => {
  const { nombre, usuario, password, rol, negocio_id } = req.body || {};
  if (!nombre || !usuario || !password || !rol) return res.status(400).json({ error: 'Faltan datos' });
  if (String(password).length < 6) return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });
  if (!['admin', 'encargado', 'mesero'].includes(rol)) return res.status(400).json({ error: 'Rol inválido' });
  if (rol !== 'admin' && !negocio_id) return res.status(400).json({ error: 'Elige el negocio' });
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

// Cada quien cambia su propia contraseña (pide la actual).
r.post('/clave', autenticar, async (req, res) => {
  const { actual, nueva } = req.body || {};
  if (String(nueva || '').length < 6) return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres' });
  const { rows: [u] } = await pool.query('SELECT password_hash FROM usuarios WHERE id = $1 AND activo', [req.usuario.id]);
  if (!u || !(await bcrypt.compare(String(actual || ''), u.password_hash))) {
    return res.status(400).json({ error: 'La contraseña actual no es esa' });
  }
  await pool.query('UPDATE usuarios SET password_hash = $2, clave_temporal = false WHERE id = $1', [req.usuario.id, await bcrypt.hash(String(nueva), 10)]);
  res.json({ ok: true });
});

// Yoni le pone una contraseña nueva a alguien que la olvidó (queda temporal).
r.post('/usuarios/:id/clave', autenticar, requiereRol('admin'), async (req, res) => {
  const nueva = String(req.body?.nueva || '');
  if (nueva.length < 6) return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });
  const { rowCount } = await pool.query('UPDATE usuarios SET password_hash = $2, clave_temporal = true WHERE id = $1',
    [Number(req.params.id) || 0, await bcrypt.hash(nueva, 10)]);
  rowCount ? res.json({ ok: true }) : res.status(404).json({ error: 'No existe' });
});

// Activar o desactivar un acceso, o cambiarle el rol y el negocio.
r.patch('/usuarios/:id', autenticar, requiereRol('admin'), async (req, res) => {
  const id = Number(req.params.id) || 0;
  const b = req.body || {};
  if (id === req.usuario.id) return res.status(400).json({ error: b.rol !== undefined ? 'No puedes cambiar tu propio rol' : 'No puedes desactivarte a ti mismo' });
  const { rows: [antes] } = await pool.query('SELECT id, rol, negocio_id, activo FROM usuarios WHERE id = $1 AND borrado_en IS NULL', [id]);
  if (!antes) return res.status(404).json({ error: 'No existe' });
  const rol = b.rol !== undefined ? b.rol : antes.rol;
  if (!['admin', 'encargado', 'mesero'].includes(rol)) return res.status(400).json({ error: 'Rol inválido' });
  let negocio = rol === 'admin' ? null : (b.negocio_id !== undefined ? Number(b.negocio_id) || null : antes.negocio_id);
  if (rol !== 'admin' && !negocio) return res.status(400).json({ error: 'Elige el negocio' });
  if (negocio) {
    const { rowCount } = await pool.query('SELECT 1 FROM negocios WHERE id = $1', [negocio]);
    if (!rowCount) return res.status(400).json({ error: 'Ese negocio no existe' });
  }
  const activo = b.activo !== undefined ? Boolean(b.activo) : antes.activo;
  const { rows: [u] } = await pool.query(
    'UPDATE usuarios SET activo = $2, rol = $3, negocio_id = $4 WHERE id = $1 RETURNING id, nombre, usuario, rol, negocio_id, activo',
    [id, activo, rol, negocio]);
  olvidarUsuario(id);
  res.json(u);
});

// Borrar un usuario. Si nunca hizo nada se borra del todo; si ya tiene
// historia (cuentas, caja, gastos…) se marca como borrado para no dañar
// esos registros: no entra más, no sale en la lista y su usuario queda libre.
r.delete('/usuarios/:id', autenticar, requiereRol('admin'), async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (id === req.usuario.id) return res.status(400).json({ error: 'No puedes borrarte a ti mismo' });
  const cliente = await pool.connect();
  try {
    const { rows: [u] } = await cliente.query('SELECT id, nombre FROM usuarios WHERE id = $1 AND borrado_en IS NULL', [id]);
    if (!u) return res.status(404).json({ error: 'No existe' });
    await cliente.query('BEGIN');
    await cliente.query('SAVEPOINT borrar');
    let completo = true;
    try {
      await cliente.query('DELETE FROM usuarios WHERE id = $1', [id]);
    } catch (e) {
      if (e.code !== '23503') throw e; // 23503: lo usan otros registros
      completo = false;
      await cliente.query('ROLLBACK TO SAVEPOINT borrar');
      await cliente.query(
        `UPDATE usuarios SET borrado_en = now(), activo = false, usuario = usuario || '#borrado' || id WHERE id = $1`, [id]);
      await cliente.query('DELETE FROM push_suscripciones WHERE usuario_id = $1', [id]);
    }
    await cliente.query('COMMIT');
    olvidarUsuario(id);
    res.json({ ok: true, completo });
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
});

module.exports = r;
