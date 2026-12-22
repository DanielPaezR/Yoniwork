// Clientes y fiados: lo que usan tanto la caja como la sección de clientes.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texto = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

// Suma con signo de los movimientos vivos de un cliente (alias m).
const SALDO = `COALESCE(SUM(CASE WHEN m.tipo = 'fiado' THEN m.monto ELSE -m.monto END) FILTER (WHERE NOT m.anulado), 0)::float`;

async function saldoDe(db, clienteId) {
  const { rows: [s] } = await db.query(`SELECT ${SALDO} AS saldo FROM cliente_movimientos m WHERE m.cliente_id = $1`, [clienteId]);
  return s.saldo;
}

// Crea el cliente (o devuelve el mismo si es un reenvío sin señal).
async function crearCliente(db, negocioId, d, usuarioId) {
  const nombre = texto(d?.nombre, 80);
  if (!nombre) return null;
  const uuid = UUID_RE.test(d.client_uuid || '') ? d.client_uuid : null;
  const { rows: [c] } = await db.query(
    `INSERT INTO clientes (negocio_id, nombre, telefono, notas, client_uuid, creado_por) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (client_uuid) DO NOTHING RETURNING *`,
    [negocioId, nombre, texto(d.telefono, 30), texto(d.notas, 300), uuid, usuarioId]);
  if (c) return c;
  const { rows: [ya] } = await db.query('SELECT * FROM clientes WHERE client_uuid = $1 AND negocio_id = $2', [uuid, negocioId]);
  return ya || null;
}

// El cliente del fiado: { id } de uno que ya existe, o { client_uuid, nombre,
// telefono } de uno nuevo. null si no sirve.
async function clienteParaFiar(db, negocioId, d, usuarioId) {
  if (Number(d?.id)) {
    const { rows: [c] } = await db.query('SELECT * FROM clientes WHERE id = $1 AND negocio_id = $2', [Number(d.id), negocioId]);
    return c || null;
  }
  return crearCliente(db, negocioId, d, usuarioId);
}

module.exports = { UUID_RE, texto, SALDO, saldoDe, crearCliente, clienteParaFiar };
