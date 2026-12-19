// Presentaciones e ingredientes de los platos, y el armado de una línea de
// pedido (precio y descripción) a partir de lo que eligió el mesero o el
// cliente. El precio siempre se calcula aquí, nunca se confía en el celular.

// Agrega a cada plato sus presentaciones e ingredientes activos.
// Bebidas del día del negocio (las que escribieron hoy, hora Colombia).
async function bebidasDeHoy(db, negocioId) {
  const { rows: [m] } = await db.query(
    `SELECT bebidas FROM menu_dia WHERE negocio_id = $1 AND fecha = (now() AT TIME ZONE 'America/Bogota')::date`, [negocioId]);
  return Array.isArray(m?.bebidas) ? m.bebidas : [];
}

async function conOpciones(db, items) {
  if (!items.length) return items;
  const ids = items.map(i => i.id);
  // Platos que traen bebida del día: se les pegan las bebidas de hoy.
  const { rows: conBebida } = await db.query(
    'SELECT id, negocio_id FROM menu_items WHERE id = ANY($1::int[]) AND incluye_bebida', [ids]);
  const bebidas = {};
  for (const n of new Set(conBebida.map(x => x.negocio_id))) bebidas[n] = await bebidasDeHoy(db, n);
  const deBebida = new Map(conBebida.map(x => [x.id, bebidas[x.negocio_id]]));
  const [pres, ings] = await Promise.all([
    db.query(
      `SELECT id, item_id, nombre, precio::float AS precio FROM menu_presentaciones
       WHERE item_id = ANY($1::int[]) AND activo ORDER BY orden, id`, [ids]),
    db.query(
      `SELECT id, item_id, nombre, tipo, precio::float AS precio, presentaciones FROM menu_ingredientes
       WHERE item_id = ANY($1::int[]) AND activo ORDER BY tipo DESC, orden, id`, [ids]),
  ]);
  return items.map(i => ({
    ...i,
    presentaciones: pres.rows.filter(p => p.item_id === i.id).map(({ item_id, ...p }) => p),
    ingredientes: ings.rows.filter(g => g.item_id === i.id).map(({ item_id, ...g }) => g),
    incluye_bebida: deBebida.has(i.id),
    bebidas: deBebida.get(i.id) || [],
  }));
}

// Precio 0 = a ese plato (o presentación, o adición) aún no le ponen precio:
// no se vende ni sale en la carta pública.
function soloConPrecio(items) {
  return items.map(i => ({
    ...i,
    presentaciones: (i.presentaciones || []).filter(p => p.precio > 0),
    ingredientes: (i.ingredientes || []).filter(g => g.tipo !== 'extra' || g.precio > 0),
  })).filter(i => (i.presentaciones.length ? true : i.precio > 0));
}

class ErrorLinea extends Error {}

// linea = { menu_item_id, presentacion_id?, sin?: [ids], extras?: [ids], adiciones?: [ids de productos], cantidad?, notas?, puesto? }
// adiciones = productos de una categoría de adiciones (porción de arroz,
// huevo…) que se suman al plato con su precio de la carta.
async function armarLinea(db, negocioId, linea, { publico = false } = {}) {
  const { rows: [plato] } = await db.query(
    `SELECT mi.id, mi.nombre, mi.precio::float AS precio, mi.disponible, COALESCE(mc.adiciones, false) AS es_adicion, mc.destino
     FROM menu_items mi LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
     WHERE mi.id = $1 AND mi.negocio_id = $2 AND mi.activo ${publico ? 'AND mi.visible_publico' : ''}`,
    [Number(linea.menu_item_id) || 0, negocioId]);
  if (!plato) throw new ErrorLinea('Ese plato no existe en el menú');
  if (publico && !plato.disponible) throw new ErrorLinea(`${plato.nombre} se agotó`);
  const [completo] = await conOpciones(db, [plato]);

  let precio = plato.precio, presentacion = null;
  if (completo.presentaciones.length) {
    presentacion = completo.presentaciones.find(p => p.id === Number(linea.presentacion_id)) || completo.presentaciones[0];
    precio = presentacion.precio;
  }
  if (!(precio > 0)) throw new ErrorLinea(`A ${plato.nombre}${presentacion && completo.presentaciones.length > 1 ? ` (${presentacion.nombre})` : ''} aún no le han puesto precio`);
  const aplica = g => !g.presentaciones?.length || (presentacion && g.presentaciones.includes(presentacion.id));
  const ids = v => new Set((Array.isArray(v) ? v : []).map(Number));
  const sinIds = ids(linea.sin), extraIds = ids(linea.extras);
  const sin = completo.ingredientes.filter(g => g.tipo === 'quitar' && aplica(g) && sinIds.has(g.id));
  const extras = completo.ingredientes.filter(g => g.tipo === 'extra' && g.precio > 0 && aplica(g) && extraIds.has(g.id));
  const adIds = [...ids(linea.adiciones)].filter(id => id !== plato.id).slice(0, 20);
  if (adIds.length && !plato.es_adicion && plato.destino !== 'barra') {
    const { rows } = await db.query(
      `SELECT mi.id, mi.nombre, mi.precio::float AS precio FROM menu_items mi JOIN menu_categorias mc ON mc.id = mi.categoria_id AND mc.adiciones AND mc.activo
       WHERE mi.id = ANY($1::int[]) AND mi.negocio_id = $2 AND mi.activo AND mi.disponible AND mi.precio > 0 ORDER BY mi.orden, mi.nombre`,
      [adIds, negocioId]);
    extras.push(...rows);
  }
  precio += extras.reduce((a, g) => a + g.precio, 0);
  // Bebida del día: si hoy hay bebidas escritas, se elige una.
  let bebida = null;
  if (completo.bebidas.length) {
    bebida = completo.bebidas.find(b => b.toLowerCase() === String(linea.bebida || '').trim().toLowerCase()) || null;
    if (!bebida) throw new ErrorLinea(`Elige la bebida del día de ${plato.nombre}`);
  }

  const llevar = linea.llevar === true || linea.opciones?.llevar === true;
  const opciones = presentacion || sin.length || extras.length || bebida || llevar ? {
    ...(presentacion && completo.presentaciones.length > 1 ? { presentacion: presentacion.nombre } : {}),
    ...(sin.length ? { sin: sin.map(g => g.nombre) } : {}),
    ...(extras.length ? { extras: extras.map(g => ({ nombre: g.nombre, precio: g.precio })) } : {}),
    ...(bebida ? { bebida } : {}),
    ...(llevar ? { llevar: true } : {}),
  } : null;
  const puesto = Math.floor(Number(linea.puesto));
  return {
    menu_item_id: plato.id,
    nombre: plato.nombre,
    precio,
    presentacion_id: presentacion?.id || null,
    opciones: opciones && Object.keys(opciones).length ? opciones : null,
    cantidad: Math.min(50, Math.max(1, Math.floor(Number(linea.cantidad) || 1))),
    notas: typeof linea.notas === 'string' && linea.notas.trim() ? linea.notas.trim().slice(0, 200) : null,
    puesto: puesto >= 1 && puesto <= 30 ? puesto : null,
  };
}

// Siguiente número de comanda del turno (empieza en 1 cada día).
async function nuevaComanda(db, { cuentaId, turnoId, usuarioId = null, origen = 'personal', uuid = null }) {
  await db.query('SELECT pg_advisory_xact_lock(4242, $1)', [turnoId || 0]);
  const { rows: [c] } = await db.query(
    `INSERT INTO comandas (cuenta_id, turno_caja_id, numero, usuario_id, origen, client_uuid)
     VALUES ($1, $2, (SELECT COALESCE(MAX(numero), 0) + 1 FROM comandas WHERE turno_caja_id = $2), $3, $4, $5)
     RETURNING id, numero`, [cuentaId, turnoId, usuarioId, origen, uuid]);
  return c;
}

module.exports = { bebidasDeHoy, conOpciones, soloConPrecio, armarLinea, ErrorLinea, nuevaComanda };
