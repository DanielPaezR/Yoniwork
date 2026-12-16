// Presentaciones e ingredientes de los platos, y el armado de una línea de
// pedido (precio y descripción) a partir de lo que eligió el mesero o el
// cliente. El precio siempre se calcula aquí, nunca se confía en el celular.

// Agrega a cada plato sus presentaciones e ingredientes activos.
async function conOpciones(db, items) {
  if (!items.length) return items;
  const ids = items.map(i => i.id);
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
  }));
}

class ErrorLinea extends Error {}

// linea = { menu_item_id, presentacion_id?, sin?: [ids], extras?: [ids], cantidad?, notas?, puesto? }
async function armarLinea(db, negocioId, linea, { publico = false } = {}) {
  const { rows: [plato] } = await db.query(
    `SELECT id, nombre, precio::float AS precio, disponible FROM menu_items
     WHERE id = $1 AND negocio_id = $2 AND activo ${publico ? 'AND visible_publico' : ''}`,
    [Number(linea.menu_item_id) || 0, negocioId]);
  if (!plato) throw new ErrorLinea('Ese plato no existe en el menú');
  if (publico && !plato.disponible) throw new ErrorLinea(`${plato.nombre} se agotó`);
  const [completo] = await conOpciones(db, [plato]);

  let precio = plato.precio, presentacion = null;
  if (completo.presentaciones.length) {
    presentacion = completo.presentaciones.find(p => p.id === Number(linea.presentacion_id)) || completo.presentaciones[0];
    precio = presentacion.precio;
  }
  const aplica = g => !g.presentaciones?.length || (presentacion && g.presentaciones.includes(presentacion.id));
  const ids = v => new Set((Array.isArray(v) ? v : []).map(Number));
  const sinIds = ids(linea.sin), extraIds = ids(linea.extras);
  const sin = completo.ingredientes.filter(g => g.tipo === 'quitar' && aplica(g) && sinIds.has(g.id));
  const extras = completo.ingredientes.filter(g => g.tipo === 'extra' && aplica(g) && extraIds.has(g.id));
  precio += extras.reduce((a, g) => a + g.precio, 0);

  const opciones = presentacion || sin.length || extras.length ? {
    ...(presentacion && completo.presentaciones.length > 1 ? { presentacion: presentacion.nombre } : {}),
    ...(sin.length ? { sin: sin.map(g => g.nombre) } : {}),
    ...(extras.length ? { extras: extras.map(g => ({ nombre: g.nombre, precio: g.precio })) } : {}),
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

module.exports = { conOpciones, armarLinea, ErrorLinea, nuevaComanda };
