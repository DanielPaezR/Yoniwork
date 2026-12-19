// Datos de un domicilio que se guardan en la cuenta (cuentas_mesa).
const txt = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

// Limpia lo que llega del formulario (personal o cliente).
function datosDomicilio(b = {}) {
  const entrega = b.entrega === 'recoger' ? 'recoger' : 'domicilio';
  const pago = ['efectivo', 'transferencia'].includes(b.pago_previsto || b.pago) ? (b.pago_previsto || b.pago) : null;
  const pagaCon = Math.round(Number(String(b.paga_con ?? '').replace(/\D/g, '')) || 0);
  return {
    entrega,
    nombre: txt(b.nombre, 60),
    telefono: txt(b.telefono, 30),
    direccion: entrega === 'recoger' ? null : txt(b.direccion, 200),
    barrio: entrega === 'recoger' ? null : txt(b.barrio, 80),
    referencia: entrega === 'recoger' ? null : txt(b.referencia, 200),
    pago_previsto: pago,
    paga_con: pago === 'efectivo' && pagaCon > 0 ? pagaCon : null,
    para_cuando: txt(b.para_cuando, 30),
    notas_domicilio: txt(b.notas_domicilio ?? b.notas, 200),
  };
}

// Costo del domicilio que se configura en la carta del negocio.
async function costoEnvio(db, negocioId) {
  const { rows: [n] } = await db.query('SELECT carta FROM negocios WHERE id = $1', [negocioId]);
  const c = Math.round(Number(n?.carta?.domicilio_costo) || 0);
  return c > 0 ? c : 0;
}

// Línea "🛵 Domicilio" con el costo del envío: no va a la cocina, solo suma.
async function agregarEnvio(db, cuentaId, costo) {
  if (!(costo > 0)) return;
  const { rows: [ya] } = await db.query(
    `SELECT 1 FROM cuenta_items WHERE cuenta_id = $1 AND menu_item_id IS NULL AND nombre = 'Domicilio (envío)' AND estado <> 'anulado'`, [cuentaId]);
  if (ya) return;
  await db.query(
    `INSERT INTO cuenta_items (cuenta_id, nombre, precio, cantidad, estado, origen) VALUES ($1, 'Domicilio (envío)', $2, 1, 'entregado', 'personal')`,
    [cuentaId, costo]);
}

module.exports = { datosDomicilio, costoEnvio, agregarEnvio };
