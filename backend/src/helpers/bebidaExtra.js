// Las bebidas que se piden con el pedido van con los platos. Las que se anotan
// después son adicionales: se cobran en las líneas "Jugo extra" y "Jarra extra",
// que se cuadran solas cada vez que cambia el pedido.
// OJO: la misma cuenta está en frontend/src/servicios/platos.js
// (adicionalesDe y porCobrar), para que el total sin señal sea igual.
const NOMBRE = 'Jugo extra', NOMBRE_JARRA = 'Jarra extra';

const contarBebidas = t => (t ? t.split(' + ').reduce((a, x) => a + (/jarra de /i.test(x) ? 0 : Number(x.match(/^(\d+)×/)?.[1] || 1)), 0) : 0);

// Cuántas van de cada bebida: { 'Jugo del día': 4, 'Jarra de guandolo': 1 }.
function bebidasPorNombre(items) {
  const m = {};
  for (const i of items) for (const x of (i.opciones?.bebida || '').split(' + ').filter(Boolean)) {
    const [, n, nombre] = x.match(/^(?:(\d+)× )?(.*)$/);
    m[nombre] = (m[nombre] || 0) + Number(n || 1);
  }
  return m;
}

// Bebidas anotadas después del pedido (adicionales) de un plato, sin pasar de
// las que tiene: [{ nombre: 'Guandolo', n: 2, gratis: 0 }]. gratis = no se cobran.
function adicionalesDe(i) {
  const van = bebidasPorNombre([i]);
  return Object.entries(i.opciones?.adicionales || {}).map(([nombre, a]) => {
    const n = nombre === 'Jugo extra' ? a.n : Math.min(a.n, van[nombre] || 0);
    return { nombre, n, gratis: Math.min(a.gratis || 0, n) };
  }).filter(a => a.n > 0);
}
// Cuántos jugos y jarras adicionales se cobran.
function porCobrar(items) {
  const r = { jugos: 0, jarras: 0 };
  for (const i of items) for (const a of adicionalesDe(i)) r[/jarra de /i.test(a.nombre) ? 'jarras' : 'jugos'] += a.n - a.gratis;
  return r;
}

// Lo que manda la app, limpio: { nombre: { n, gratis } } o null.
function limpiarAdicionales(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const si = Object.entries(v).slice(0, 20).map(([k, a]) => {
    const n = Math.min(100, Math.max(0, Math.floor(Number(a?.n)) || 0));
    return [k.slice(0, 120), { n, gratis: Math.min(n, Math.max(0, Math.floor(Number(a?.gratis)) || 0)) }];
  }).filter(([k, a]) => k && a.n);
  return si.length ? Object.fromEntries(si) : null;
}

// Si de un plato quitan unidades, se van también sus bebidas (si no, la que
// sobra quedaría sin plato). Las que ya eran de más se conservan.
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

// Deja las líneas "Jugo extra" y "Jarra extra" en lo que toca. Dentro de una transacción.
async function cuadrarExtras(db, cuentaId) {
  const { rows: [c] } = await db.query(
    `SELECT c.estado, n.precio_bebida_extra::float AS precio, n.precio_jarra_extra::float AS precio_jarra FROM cuentas_mesa c JOIN negocios n ON n.id = c.negocio_id WHERE c.id = $1 FOR UPDATE OF c`, [cuentaId]);
  if (c?.estado !== 'abierta') return;
  const { rows: items } = await db.query(
    `SELECT opciones FROM cuenta_items WHERE cuenta_id = $1 AND estado NOT IN ('anulado', 'por_confirmar') AND opciones->'adicionales' IS NOT NULL`, [cuentaId]);
  const cobro = porCobrar(items);
  await ponerLinea(db, cuentaId, NOMBRE, c.precio > 0 ? cobro.jugos : 0, c.precio);
  await ponerLinea(db, cuentaId, NOMBRE_JARRA, c.precio_jarra > 0 ? cobro.jarras : 0, c.precio_jarra);
}

async function ponerLinea(db, cuentaId, nombre, extra, precio) {
  const { rows: [linea] } = await db.query(
    `SELECT id, cantidad, estado FROM cuenta_items WHERE cuenta_id = $1 AND menu_item_id IS NULL AND nombre = $2 ORDER BY id LIMIT 1`, [cuentaId, nombre]);
  if (!linea) {
    if (extra) await db.query(`INSERT INTO cuenta_items (cuenta_id, nombre, precio, cantidad, estado) VALUES ($1, $2, $3, $4, 'entregado')`, [cuentaId, nombre, precio, extra]);
  } else if (!extra) {
    if (linea.estado !== 'anulado') await db.query(`UPDATE cuenta_items SET estado = 'anulado' WHERE id = $1`, [linea.id]);
  } else {
    await db.query(
      `UPDATE cuenta_items SET cantidad = $2, precio = CASE WHEN estado = 'anulado' THEN $3 ELSE precio END, estado = 'entregado' WHERE id = $1`, [linea.id, extra, precio]);
  }
}

module.exports = { bebidasPorNombre, limpiarAdicionales, NOMBRES_EXTRA: [NOMBRE, NOMBRE_JARRA], cuadrarExtras, recortarBebidas };
