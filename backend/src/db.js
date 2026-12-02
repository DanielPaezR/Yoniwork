const { Pool } = require('pg');

// Railway entrega DATABASE_URL; en local sin SSL.
const conexion = process.env.DATABASE_URL;
const usaSSL = conexion && !/localhost|127\.0\.0\.1/.test(conexion) && process.env.PGSSLMODE !== 'disable';

const pool = new Pool({
  connectionString: conexion,
  ssl: usaSSL ? { rejectUnauthorized: false } : false,
  max: 10,
});

// Ejecuta fn dentro de una transacción con su propio cliente.
async function transaccion(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports = { pool, transaccion };
