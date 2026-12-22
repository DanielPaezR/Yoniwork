// Cada plato que trae bebida incluye una por unidad; las de más se cobran en
// una línea "Jugo extra" que se cuadra sola cada vez que cambia el pedido.
// OJO: la misma cuenta está en frontend/src/servicios/platos.js
// (bebidasIncluidas y contarBebidas), para que el total sin señal sea igual.
const NOMBRE = 'Jugo extra';

const contarBebidas = t => (t ? t.split(' + ').reduce((a, x) => a + (/jarra de /i.test(x) ? 0 : Number(x.match(/^(\d+)×/)?.[1] || 1)), 0) : 0);

function parteSuelta(i) {
  const el = i.opciones?.elegidas || [], de = (g, sin) => el.some(e => e.grupo === g && e.nombre !== sin);
  const sopa = de('Sopa del día', 'Sin sopa'), seco = de('Seco del día', 'Sin seco');
  return sopa === seco || el.some(e => e.grupo === 'Plato del día') ? null : sopa ? 'sopa' : 'seco';
}

// Una por plato. La sopa y el seco que se piden sueltos para la misma persona
// son un solo menú: una bebida. Lo pedido por QR ya trae una por línea.
function bebidasIncluidas(items) {
  let n = 0;
  const sueltos = new Map();
  for (const i of items) {
    const parte = i.origen === 'qr' ? null : parteSuelta(i);
    if (!parte) { n += i.cantidad; continue; }
    const k = i.puesto || 0;
    if (!sueltos.has(k)) sueltos.set(k, { sopa: 0, seco: 0 });
    sueltos.get(k)[parte] += i.cantidad;
  }
  for (const s of sueltos.values()) n += Math.max(s.sopa, s.seco);
  return n;
}

// Si de un plato quitan unidades, se van también sus bebidas (si no, la que
// sobra se cobraría como extra). Las que ya eran de más se conservan.
function recortarBebidas(etiqueta, antes, ahora) {
  const total = contarBebidas(etiqueta);
  let sobran = total - Math.max(total - (antes - ahora), ahora);
  if (ahora >= antes || sobran <= 0) return etiqueta;
  return etiqueta.split(' + ').reverse().map(p => {
    const m = p.match(/^(\d+)×\s*(.+)$/), n = m ? Number(m[1]) : 1, b = m ? m[2] : p
    if (/jarra de /i.test(b)) return p;
    const quita = Math.min(n, sobran);
    sobran -= quita;
    return n - quita > 1 ? `${n - quita}× ${b}` : n - quita ? b : null;
  }).filter(Boolean).reverse().join(' + ') || null;
}

// Deja la línea "Jugo extra" en lo que toca. Dentro de una transacción.
async function cuadrarExtras(db, cuentaId) {
  const { rows: [c] } = await db.query(
    `SELECT c.estado, c.jugos_sin_cobrar AS gratis, n.precio_bebida_extra::float AS precio FROM cuentas_mesa c JOIN negocios n ON n.id = c.negocio_id WHERE c.id = $1 FOR UPDATE OF c`, [cuentaId]);
  if (c?.estado !== 'abierta') return;
  const { rows: items } = await db.query(
    `SELECT i.cantidad, i.opciones, i.puesto, i.origen, m.incluye_bebida AS trae FROM cuenta_items i JOIN menu_items m ON m.id = i.menu_item_id
     WHERE i.cuenta_id = $1 AND i.estado NOT IN ('anulado', 'por_confirmar') AND (m.incluye_bebida OR i.opciones->>'bebida' IS NOT NULL)`, [cuentaId]);
  const deMas = Math.max(0, items.reduce((a, i) => a + contarBebidas(i.opciones?.bebida), 0) - bebidasIncluidas(items.filter(i => i.trae)));
  // Las que marcaron como parte del plato no se cobran (nunca más de las que hay de más).
  const gratis = Math.min(c.gratis, deMas);
  if (gratis !== c.gratis) await db.query('UPDATE cuentas_mesa SET jugos_sin_cobrar = $2 WHERE id = $1', [cuentaId, gratis]);
  const extra = c.precio > 0 ? deMas - gratis : 0;
  const { rows: [linea] } = await db.query(
    `SELECT id, cantidad, estado FROM cuenta_items WHERE cuenta_id = $1 AND menu_item_id IS NULL AND nombre = $2 ORDER BY id LIMIT 1`, [cuentaId, NOMBRE]);
  if (!linea) {
    if (extra) await db.query(`INSERT INTO cuenta_items (cuenta_id, nombre, precio, cantidad, estado) VALUES ($1, $2, $3, $4, 'entregado')`, [cuentaId, NOMBRE, c.precio, extra]);
  } else if (!extra) {
    if (linea.estado !== 'anulado') await db.query(`UPDATE cuenta_items SET estado = 'anulado' WHERE id = $1`, [linea.id]);
  } else {
    await db.query(
      `UPDATE cuenta_items SET cantidad = $2, precio = CASE WHEN estado = 'anulado' THEN $3 ELSE precio END, estado = 'entregado' WHERE id = $1`, [linea.id, extra, c.precio]);
  }
}

module.exports = { NOMBRE_EXTRA: NOMBRE, cuadrarExtras, recortarBebidas };
