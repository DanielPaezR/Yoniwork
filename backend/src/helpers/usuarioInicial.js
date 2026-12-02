const bcrypt = require('bcryptjs');

// Si no hay ningún usuario, crea el admin con ADMIN_USUARIO / ADMIN_PASSWORD.
async function crearAdminSiFalta(pool) {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM usuarios');
  if (rows[0].n > 0) return;
  const usuario = process.env.ADMIN_USUARIO;
  const password = process.env.ADMIN_PASSWORD;
  if (!usuario || !password) {
    console.warn('⚠️  No hay usuarios. Define ADMIN_USUARIO y ADMIN_PASSWORD para crear el administrador.');
    return;
  }
  const hash = await bcrypt.hash(password, 10);
  await pool.query(
    `INSERT INTO usuarios (nombre, usuario, password_hash, rol) VALUES ($1, $2, $3, 'admin')`,
    [process.env.ADMIN_NOMBRE || 'Yoni', usuario.toLowerCase(), hash]
  );
  console.log(`👤 Administrador "${usuario}" creado`);
}

module.exports = { crearAdminSiFalta };
