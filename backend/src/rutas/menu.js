// Menú (categorías y platos) y mesas (zonas y mesas) de cada negocio.
// Yoni administra todo; el encargado puede marcar un plato como agotado.
const express = require('express');
const crypto = require('crypto');
const { pool, transaccion } = require('../db');
const { conOpciones } = require('../helpers/platos');
const { autenticar, requiereRol, puedeVerNegocio } = require('../middleware/auth');

const { TIPOS } = require('../helpers/tipoDia');

const r = express.Router();
r.use(autenticar);

function negocioDe(req, res) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  if (!id) { res.status(400).json({ error: 'Elige el negocio' }); return null; }
  if (!puedeVerNegocio(req.usuario, id)) { res.status(403).json({ error: 'No tienes acceso a este negocio' }); return null; }
  return id;
}

// Mesas y zonas: Yoni en cualquier negocio; el encargado solo en el suyo.
function negocioAcomodar(req, res) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  if (!id) { res.status(400).json({ error: 'Elige el negocio' }); return null; }
  const u = req.usuario;
  if (u.rol !== 'admin' && !(u.negocio_id && Number(u.negocio_id) === id)) { res.status(403).json({ error: 'Solo puedes organizar las mesas de tu negocio' }); return null; }
  return id;
}
async function negocioDeFila(tabla, id) {
  const { rows: [f] } = await pool.query(`SELECT negocio_id FROM ${tabla} WHERE id = $1`, [Number(id) || 0]);
  return f?.negocio_id;
}

// Menú (platos, precios, categorías, fotos): Yoni en cualquier negocio; el
// encargado solo en el suyo.
const puedeMenu = (u, negocioId) => u.rol === 'admin' || (u.rol === 'encargado' && u.negocio_id && Number(u.negocio_id) === Number(negocioId));
function negocioMenu(req, res) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  if (!id) { res.status(400).json({ error: 'Elige el negocio' }); return null; }
  if (!puedeMenu(req.usuario, id)) { res.status(403).json({ error: 'Solo puedes cambiar el menú de tu negocio' }); return null; }
  return id;
}
// Para rutas /:id de una tabla del menú: deja seguir solo si es de su negocio.
// soloAgotado: los demás del negocio (mesero, barra) pueden marcar agotado.
const delMenu = (tabla, soloAgotado = false) => async (req, res, next) => {
  const negocioId = await negocioDeFila(tabla, req.params.id);
  if (!negocioId) return res.status(404).json({ error: 'No existe' });
  const delNegocio = req.usuario.negocio_id && Number(req.usuario.negocio_id) === Number(negocioId);
  if (!puedeMenu(req.usuario, negocioId) && !(soloAgotado && delNegocio)) return res.status(403).json({ error: 'Solo puedes cambiar el menú de tu negocio' });
  req.negocioFila = negocioId;
  if (req.body?.categoria_id && await negocioDeFila('menu_categorias', req.body.categoria_id) !== negocioId) return res.status(400).json({ error: 'Categoría inválida' });
  next();
};

// Actualiza solo los campos permitidos que vengan en el cuerpo.
async function actualizar(tabla, id, cuerpo, permitidos, extraWhere = '', extraParams = []) {
  const campos = permitidos.filter(c => cuerpo[c] !== undefined);
  if (!campos.length) return null;
  const params = campos.map(c => (cuerpo[c] === '' ? null : cuerpo[c]));
  const sets = campos.map((c, i) => `${c} = $${i + 1}`).join(', ');
  params.push(id, ...extraParams);
  const { rows } = await pool.query(
    `UPDATE ${tabla} SET ${sets} WHERE id = $${campos.length + 1} ${extraWhere} RETURNING *`, params
  );
  return rows[0];
}

// ---------- menú ----------
r.get('/menu', async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const [cats, items] = await Promise.all([
    pool.query('SELECT * FROM menu_categorias WHERE negocio_id = $1 AND activo ORDER BY orden, nombre', [negocioId]),
    pool.query(
      `SELECT id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible, visible_publico, orden, costo_afuera::float AS costo_afuera
       FROM menu_items WHERE negocio_id = $1 AND activo ORDER BY orden, nombre`, [negocioId]),
  ]);
  res.json({ categorias: cats.rows, items: await conOpciones(pool, items.rows) });
});

r.post('/menu/categorias', async (req, res) => {
  const negocioId = negocioMenu(req, res); if (!negocioId) return;
  const { nombre, destino } = req.body || {};
  if (!nombre?.trim()) return res.status(400).json({ error: 'Escribe el nombre' });
  const { rows } = await pool.query(
    `INSERT INTO menu_categorias (negocio_id, nombre, destino, orden)
     VALUES ($1, $2, $3, (SELECT COALESCE(MAX(orden), 0) + 1 FROM menu_categorias WHERE negocio_id = $1)) RETURNING *`,
    [negocioId, nombre.trim(), destino === 'barra' ? 'barra' : 'cocina']
  );
  res.status(201).json(rows[0]);
});

r.put('/menu/categorias/:id', delMenu('menu_categorias'), async (req, res) => {
  const fila = await actualizar('menu_categorias', req.params.id, req.body || {}, ['nombre', 'destino', 'orden', 'activo', 'adiciones']);
  fila ? res.json(fila) : res.status(404).json({ error: 'No existe' });
});

r.post('/menu/items', async (req, res) => {
  const negocioId = negocioMenu(req, res); if (!negocioId) return;
  const { nombre, precio, categoria_id, descripcion, costo_afuera } = req.body || {};
  if (categoria_id && await negocioDeFila('menu_categorias', categoria_id) !== negocioId) return res.status(400).json({ error: 'Categoría inválida' });
  if (!nombre?.trim()) return res.status(400).json({ error: 'Escribe el nombre' });
  if (!(Number(precio) >= 0)) return res.status(400).json({ error: 'Precio inválido' });
  const { rows } = await pool.query(
    `INSERT INTO menu_items (negocio_id, categoria_id, nombre, precio, descripcion, costo_afuera)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible, visible_publico, orden, costo_afuera::float AS costo_afuera`,
    [negocioId, categoria_id || null, nombre.trim(), Number(precio), descripcion?.trim() || null, Number(costo_afuera) > 0 ? Number(costo_afuera) : null]
  );
  if (req.body.fijo_dia === true) await pool.query('UPDATE menu_items SET fijo_dia = true, fijo_dia_tipo = $2 WHERE id = $1', [rows[0].id, TIPOS.includes(req.body.fijo_dia_tipo) ? req.body.fijo_dia_tipo : null]);
  if (req.body.incluye_bebida === true) await pool.query('UPDATE menu_items SET incluye_bebida = true WHERE id = $1', [rows[0].id]);
  res.status(201).json(rows[0]);
});

r.put('/menu/items/:id', delMenu('menu_items', true), async (req, res) => {
  if (req.body?.fijo_dia_tipo && !TIPOS.includes(req.body.fijo_dia_tipo)) return res.status(400).json({ error: 'Elige sopa o seco' });
  // Yoni y el encargado (en su negocio) cambian todo; otros roles del negocio, solo agotado / disponible.
  const permitidos = ['admin', 'encargado'].includes(req.usuario.rol)
    ? ['nombre', 'precio', 'categoria_id', 'descripcion', 'disponible', 'visible_publico', 'orden', 'activo', 'costo_afuera', 'incluye_bebida', 'fijo_dia', 'fijo_dia_tipo', 'precio_solo_sopa', 'precio_solo_seco', 'precios_secos']
    : ['disponible'];
  if (req.body?.precios_secos !== undefined) {
    const lista = (Array.isArray(req.body.precios_secos) ? req.body.precios_secos : []).slice(0, 20)
      .map(x => ({ nombre: String(x?.nombre || '').trim().slice(0, 40), precio: Number(x?.precio) || 0 })).filter(x => x.nombre && x.precio > 0 && x.precio < 1e8);
    req.body.precios_secos = JSON.stringify(lista);
  }
  const fila = await actualizar('menu_items', req.params.id, req.body || {}, permitidos);
  fila ? res.json({ ...fila, precio: Number(fila.precio), costo_afuera: fila.costo_afuera == null ? null : Number(fila.costo_afuera) }) : res.status(404).json({ error: 'No existe' });
});

// ---------- fotos de los platos ----------
// La app manda la foto ya achicada (JPEG de ~800 px) como "data:image/...;base64,".
const TIPOS_FOTO = ['image/jpeg', 'image/webp', 'image/png'];
const SELECT_ITEM = 'id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible, visible_publico, orden, costo_afuera::float AS costo_afuera';

r.put('/menu/items/:id/foto', delMenu('menu_items'), async (req, res) => {
  const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.imagen || '');
  if (!m || !TIPOS_FOTO.includes(m[1])) return res.status(400).json({ error: 'La foto debe ser JPG, PNG o WebP' });
  const imagen = Buffer.from(m[2], 'base64');
  if (imagen.length > 700 * 1024) return res.status(413).json({ error: 'La foto es muy pesada' });
  const id = Number(req.params.id);
  const { rows } = await pool.query(
    `WITH f AS (
       INSERT INTO menu_fotos (item_id, imagen, tipo) SELECT id, $2, $3 FROM menu_items WHERE id = $1
       ON CONFLICT (item_id) DO UPDATE SET imagen = EXCLUDED.imagen, tipo = EXCLUDED.tipo, credito = NULL, actualizado_en = now()
       RETURNING item_id, actualizado_en)
     UPDATE menu_items i SET foto_url = '/api/publico/fotos/' || f.item_id || '?v=' || floor(extract(epoch FROM f.actualizado_en))::bigint
     FROM f WHERE i.id = f.item_id
     RETURNING i.id, i.categoria_id, i.nombre, i.descripcion, i.precio::float AS precio, i.foto_url, i.disponible, i.visible_publico, i.orden`,
    [id, imagen, m[1]]
  );
  rows[0] ? res.json(rows[0]) : res.status(404).json({ error: 'No existe' });
});

r.delete('/menu/items/:id/foto', delMenu('menu_items'), async (req, res) => {
  await pool.query('DELETE FROM menu_fotos WHERE item_id = $1', [req.params.id]);
  const { rows } = await pool.query(`UPDATE menu_items SET foto_url = NULL WHERE id = $1 RETURNING ${SELECT_ITEM}`, [req.params.id]);
  rows[0] ? res.json(rows[0]) : res.status(404).json({ error: 'No existe' });
});

// Se acabó (o volvió) una sola opción del plato: { presentacion_id | opcion_id, agotado }
r.put('/menu/items/:id/agotado', delMenu('menu_items', true), async (req, res) => {
  const b = req.body || {}, pres = Number(b.presentacion_id) || 0, op = Number(b.opcion_id) || 0;
  const { rowCount } = pres
    ? await pool.query('UPDATE menu_presentaciones SET agotado = $3 WHERE id = $1 AND item_id = $2 AND activo', [pres, req.params.id, b.agotado === true])
    : await pool.query("UPDATE menu_ingredientes SET agotado = $3 WHERE id = $1 AND item_id = $2 AND activo AND tipo = 'opcion'", [op, req.params.id, b.agotado === true]);
  rowCount ? res.json({ ok: true }) : res.status(404).json({ error: 'Esa opción ya no está en el plato' });
});

// ---------- presentaciones e ingredientes ----------
// Reemplaza todas las opciones del plato de una vez:
// { presentaciones: [{ id?, nombre, precio }], ingredientes: [{ id?, nombre, tipo, precio, presentaciones: [indices o ids] }] }
// En ingredientes.presentaciones se usan las POSICIONES (0, 1…) de la lista
// de presentaciones enviada, porque las nuevas aún no tienen id.
r.put('/menu/items/:id/opciones', delMenu('menu_items'), async (req, res) => {
  const itemId = Number(req.params.id);
  const pres = Array.isArray(req.body.presentaciones) ? req.body.presentaciones.slice(0, 12) : [];
  const ings = Array.isArray(req.body.ingredientes) ? req.body.ingredientes.slice(0, 60) : [];
  for (const p of pres) {
    if (!String(p.nombre || '').trim()) return res.status(400).json({ error: 'Cada presentación necesita nombre' });
    if (!(Number(p.precio) >= 0)) return res.status(400).json({ error: `Revisa el precio de ${p.nombre}` });
  }
  for (const g of ings) if (!String(g.nombre || '').trim()) return res.status(400).json({ error: 'Cada ingrediente necesita nombre' });
  const resultado = await transaccion(async db => {
    const { rows: [item] } = await db.query('SELECT id FROM menu_items WHERE id = $1 FOR UPDATE', [itemId]);
    if (!item) return null;
    // Presentaciones: se actualizan las que ya existían (por id) para no
    // romper los pedidos viejos; las que no vienen se desactivan.
    const { rows: viejas } = await db.query('SELECT id FROM menu_presentaciones WHERE item_id = $1 AND activo', [itemId]);
    const ids = [];
    for (const [k, p] of pres.entries()) {
      const existe = viejas.some(v => v.id === Number(p.id));
      const { rows: [f] } = existe
        ? await db.query('UPDATE menu_presentaciones SET nombre = $2, precio = $3, orden = $4 WHERE id = $1 RETURNING id',
            [Number(p.id), p.nombre.trim().slice(0, 60), Number(p.precio), k])
        : await db.query('INSERT INTO menu_presentaciones (item_id, nombre, precio, orden) VALUES ($1, $2, $3, $4) RETURNING id',
            [itemId, p.nombre.trim().slice(0, 60), Number(p.precio), k]);
      ids.push(f.id);
    }
    await db.query('UPDATE menu_presentaciones SET activo = false WHERE item_id = $1 AND activo AND NOT (id = ANY($2::int[]))', [itemId, ids]);
    // El precio del plato queda como el de la primera presentación (lo usa la carta).
    if (ids.length) await db.query('UPDATE menu_items SET precio = $2 WHERE id = $1', [itemId, Number(pres[0].precio)]);

    // Lo que estaba agotado sigue agotado aunque se edite el plato.
    const clave = g => `${String(g.grupo || '').trim()}|${g.nombre.trim()}`.toLowerCase();
    const { rows: acabados } = await db.query("UPDATE menu_ingredientes SET activo = false WHERE item_id = $1 AND activo RETURNING nombre, grupo, tipo, agotado", [itemId]);
    const agotados = new Set(acabados.filter(g => g.agotado && g.tipo === 'opcion').map(clave));
    for (const [k, g] of ings.entries()) {
      const en = Array.isArray(g.presentaciones) ? g.presentaciones.map(Number).filter(i => ids[i]).map(i => ids[i]) : [];
      const tipo = ['extra', 'opcion'].includes(g.tipo) ? g.tipo : 'quitar';
      await db.query(
        `INSERT INTO menu_ingredientes (item_id, nombre, tipo, precio, presentaciones, orden, grupo, agotado) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [itemId, g.nombre.trim().slice(0, 60), tipo, tipo !== 'quitar' ? Math.max(0, Number(g.precio) || 0) : 0,
         en.length && en.length < ids.length ? en : null, k,
         tipo === 'opcion' ? String(g.grupo || '').trim().slice(0, 40) || 'Opción' : null, tipo === 'opcion' && agotados.has(clave(g))]);
    }
    await db.query('SELECT poner_huevo($1)', [itemId]); // si lleva huevo, se pregunta cómo
    const { rows: [fila] } = await db.query(`SELECT ${SELECT_ITEM} FROM menu_items WHERE id = $1`, [itemId]);
    return (await conOpciones(db, [fila]))[0];
  });
  resultado ? res.json(resultado) : res.status(404).json({ error: 'No existe' });
});

// ---------- pantalla de cocina ----------
// Enlace secreto para abrir la pantalla de cocina en cualquier celular,
// tableta o televisor sin usuario ni clave. nuevo = cambiarlo (el viejo deja de servir).
r.post('/cocina/enlace', requiereRol('admin'), async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const { rows: [n] } = await pool.query('SELECT cocina_token, cocina_codigo FROM negocios WHERE id = $1', [negocioId]);
  if (!n) return res.status(404).json({ error: 'No existe' });
  let { cocina_token: token, cocina_codigo: codigo } = n;
  if (!token || !codigo || req.body.nuevo) {
    if (!token || req.body.nuevo) token = crypto.randomBytes(12).toString('hex');
    // Código corto para escribirlo a mano en el televisor (sin i, l, o, 0, 1).
    const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
    for (let intento = 0; intento < 20; intento++) {
      codigo = Array.from(crypto.randomBytes(6), b => letras[b % letras.length]).join('');
      try {
        await pool.query('UPDATE negocios SET cocina_token = $2, cocina_codigo = $3 WHERE id = $1', [negocioId, token, codigo]);
        break;
      } catch (e) { if (e.code !== '23505' || intento === 19) throw e; }
    }
  }
  res.json({ token, codigo });
});

// ---------- zonas y mesas ----------
r.get('/mesas', async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const [zonas, mesas, elementos, negocio, zonaCeldas] = await Promise.all([
    pool.query('SELECT id, nombre, consumo_minimo::float AS consumo_minimo, color, orden, columnas, filas FROM zonas WHERE negocio_id = $1 AND activo ORDER BY orden, nombre', [negocioId]),
    pool.query('SELECT id, nombre, zona_id, capacidad, qr_token, pos_x, pos_y, ancho, alto, forma, por_limpiar, celda_col, celda_fila, celdas_ancho, celdas_alto FROM mesas WHERE negocio_id = $1 AND activo ORDER BY id', [negocioId]),
    pool.query('SELECT id, zona_id, tipo, etiqueta, pos_x, pos_y, ancho, alto FROM plano_elementos WHERE negocio_id = $1 ORDER BY id', [negocioId]),
    pool.query('SELECT plano_columnas AS columnas, plano_filas AS filas FROM negocios WHERE id = $1', [negocioId]),
    pool.query('SELECT col, fila, zona_id FROM plano_zona_celdas WHERE negocio_id = $1', [negocioId]),
  ]);
  // cuadricula = la del salón cuando el negocio no tiene zonas.
  res.json({ zonas: zonas.rows, mesas: mesas.rows, elementos: elementos.rows, cuadricula: negocio.rows[0] || {}, zona_celdas: zonaCeldas.rows });
});

// Yoni o el encargado del negocio (al dibujar el plano) pueden crear zonas.
r.post('/zonas', async (req, res) => {
  const negocioId = negocioAcomodar(req, res); if (!negocioId) return;
  const { nombre, consumo_minimo, color } = req.body || {};
  if (!nombre?.trim()) return res.status(400).json({ error: 'Escribe el nombre' });
  try {
    const { rows } = await pool.query(
      `INSERT INTO zonas (negocio_id, nombre, consumo_minimo, color, orden)
       VALUES ($1, $2, $3, COALESCE($4, '#a35cff'), (SELECT COALESCE(MAX(orden), 0) + 1 FROM zonas WHERE negocio_id = $1))
       RETURNING id, nombre, consumo_minimo::float AS consumo_minimo, color, orden`,
      [negocioId, nombre.trim(), Number(consumo_minimo) || 0, color]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya hay una zona con ese nombre' });
    throw e;
  }
});

r.put('/zonas/:id', async (req, res) => {
  req.body = { ...(req.body || {}), negocio_id: await negocioDeFila('zonas', req.params.id) };
  if (!req.body.negocio_id) return res.status(404).json({ error: 'No existe' });
  if (!negocioAcomodar(req, res)) return;
  delete req.body.negocio_id;
  const fila = await actualizar('zonas', req.params.id, req.body || {}, ['nombre', 'consumo_minimo', 'color', 'orden', 'activo']);
  fila ? res.json(fila) : res.status(404).json({ error: 'No existe' });
});

// Crea una mesa o varias seguidas ("1" a "12") de una vez.
r.post('/mesas', async (req, res) => {
  const negocioId = negocioAcomodar(req, res); if (!negocioId) return;
  if (req.body?.zona_id && await negocioDeFila('zonas', req.body.zona_id) !== negocioId) return res.status(400).json({ error: 'Zona inválida' });
  const { nombre, zona_id, capacidad, desde, hasta, prefijo } = req.body || {};
  const nombres = [];
  if (desde !== undefined && hasta !== undefined) {
    const a = Number(desde), b = Number(hasta);
    if (!(a > 0 && b >= a && b - a < 100)) return res.status(400).json({ error: 'Rango inválido' });
    for (let i = a; i <= b; i++) nombres.push(`${prefijo || ''}${i}`);
  } else if (nombre?.trim()) {
    nombres.push(nombre.trim());
  } else {
    return res.status(400).json({ error: 'Escribe el nombre de la mesa' });
  }
  const { rows } = await pool.query(
    `INSERT INTO mesas (negocio_id, nombre, zona_id, capacidad)
     SELECT $1, n, $3, $4 FROM unnest($2::text[]) AS n
     RETURNING id, nombre, zona_id, capacidad, qr_token, pos_x, pos_y, ancho, alto, forma`,
    [negocioId, nombres, zona_id || null, capacidad || null]
  );
  res.status(201).json(rows);
});

// Guardar el plano de una zona, en % del plano. Lo puede acomodar Yoni o el
// encargado de ese negocio, allá mismo en el salón:
//   mesas: [{ id | nuevo: true, nombre?, pos_x, pos_y, ancho, alto, forma, quitar? }]
//   elementos: [{ tipo, etiqueta, pos_x, pos_y, ancho, alto }] (reemplaza los de la zona)
const FORMAS = ['cuadrada', 'redonda', 'sofa', 'periquera', 'larga', 'alta'];
const TIPOS_ELEMENTO = ['ventana', 'poste', 'cuadro', 'barra', 'puerta', 'planta', 'cocina', 'pared', 'texto'];
r.post('/mesas/plano', async (req, res) => {
  const negocioId = negocioAcomodar(req, res); if (!negocioId) return;
  const mesas = Array.isArray(req.body.mesas) ? req.body.mesas.slice(0, 200) : [];
  // general = un solo plano para todo el negocio (las zonas se pintan encima).
  const general = req.body.general === true;
  const zonaId = general ? null : Number(req.body.zona_id) || null;
  const n = v => (Number.isFinite(Number(v)) ? Math.min(100, Math.max(0, Number(v))) : null);
  const celda = v => (v === null || v === undefined || v === '' || !Number.isInteger(Number(v)) ? null : Math.min(49, Math.max(0, Number(v))));
  const lado = v => (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 12 ? Number(v) : null);
  const columnas = lado(req.body.columnas), filas = lado(req.body.filas);
  const nombre = v => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 30) : null);
  try {
    await transaccion(async db => {
      if (zonaId) {
        const { rows: [z] } = await db.query('SELECT 1 FROM zonas WHERE id = $1 AND negocio_id = $2', [zonaId, negocioId]);
        if (!z) throw Object.assign(new Error('Zona inválida'), { http: 400 });
      }
      if (columnas && filas) {
        if (zonaId && !general) await db.query('UPDATE zonas SET columnas = $2, filas = $3 WHERE id = $1', [zonaId, columnas, filas]);
        else await db.query('UPDATE negocios SET plano_columnas = $2, plano_filas = $3 WHERE id = $1', [negocioId, columnas, filas]);
      }
      // Zonas de cada mesa (las manda el plano general) y celdas pintadas.
      const { rows: zs } = await db.query('SELECT id FROM zonas WHERE negocio_id = $1 AND activo', [negocioId]);
      const zonaValida = v => (zs.some(z => z.id === Number(v)) ? Number(v) : null);
      if (general && Array.isArray(req.body.zona_celdas)) {
        await db.query('DELETE FROM plano_zona_celdas WHERE negocio_id = $1', [negocioId]);
        for (const c of req.body.zona_celdas.slice(0, 400)) {
          const z = zonaValida(c.zona_id), col = celda(c.col), fila = celda(c.fila);
          if (z && col !== null && fila !== null) {
            await db.query('INSERT INTO plano_zona_celdas (negocio_id, col, fila, zona_id) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [negocioId, col, fila, z]);
          }
        }
      }
      const tam = v => (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 6 ? Number(v) : 1);
      for (const m of mesas) {
        const forma = FORMAS.includes(m.forma) ? m.forma : 'cuadrada';
        const zonaMesa = general ? zonaValida(m.zona_id) : zonaId;
        if (m.nuevo) {
          if (!nombre(m.nombre)) continue;
          await db.query(
            `INSERT INTO mesas (negocio_id, nombre, zona_id, pos_x, pos_y, ancho, alto, forma, celda_col, celda_fila, celdas_ancho, celdas_alto)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [negocioId, nombre(m.nombre), zonaMesa, n(m.pos_x), n(m.pos_y), n(m.ancho), n(m.alto), forma, celda(m.celda_col), celda(m.celda_fila), tam(m.celdas_ancho), tam(m.celdas_alto)]);
        } else if (m.quitar) {
          const { rows: [ocupada] } = await db.query(
            `SELECT 1 FROM cuentas_mesa WHERE estado = 'abierta' AND (mesa_id = $1 OR $1 = ANY(mesas_unidas))`, [Number(m.id) || 0]);
          if (ocupada) throw Object.assign(new Error('No se puede quitar una mesa con cuenta abierta'), { http: 409 });
          await db.query('UPDATE mesas SET activo = false WHERE id = $1 AND negocio_id = $2', [Number(m.id) || 0, negocioId]);
        } else {
          await db.query(
            `UPDATE mesas SET pos_x = $3, pos_y = $4, ancho = $5, alto = $6, forma = $7, nombre = COALESCE($8, nombre), celda_col = $9, celda_fila = $10,
               celdas_ancho = $11, celdas_alto = $12, zona_id = CASE WHEN $13 THEN $14::int ELSE zona_id END
             WHERE id = $1 AND negocio_id = $2`,
            [Number(m.id) || 0, negocioId, n(m.pos_x), n(m.pos_y), n(m.ancho), n(m.alto), forma, nombre(m.nombre), celda(m.celda_col), celda(m.celda_fila),
             tam(m.celdas_ancho), tam(m.celdas_alto), general, zonaMesa]);
        }
      }
      if (Array.isArray(req.body.elementos)) {
        if (general) await db.query('DELETE FROM plano_elementos WHERE negocio_id = $1', [negocioId]);
        else await db.query('DELETE FROM plano_elementos WHERE negocio_id = $1 AND zona_id IS NOT DISTINCT FROM $2', [negocioId, zonaId]);
        for (const e of req.body.elementos.slice(0, 100)) {
          if (!TIPOS_ELEMENTO.includes(e.tipo)) continue;
          await db.query(
            `INSERT INTO plano_elementos (negocio_id, zona_id, tipo, etiqueta, pos_x, pos_y, ancho, alto) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [negocioId, zonaId, e.tipo, typeof e.etiqueta === 'string' ? e.etiqueta.trim().slice(0, 40) || null : null,
             n(e.pos_x) ?? 0, n(e.pos_y) ?? 0, n(e.ancho) ?? 10, n(e.alto) ?? 4]);
        }
      }
    });
  } catch (e) {
    if (e.http) return res.status(e.http).json({ error: e.message });
    if (e.code === '23505') return res.status(409).json({ error: 'Ya hay una mesa con ese nombre' });
    throw e;
  }
  res.json({ ok: true });
});

// La mesa quedó limpia después de que se fueron.
r.post('/mesas/:id/limpia', async (req, res) => {
  const { rows: [m] } = await pool.query('SELECT negocio_id FROM mesas WHERE id = $1', [Number(req.params.id) || 0]);
  if (!m || !puedeVerNegocio(req.usuario, m.negocio_id)) return res.status(404).json({ error: 'No existe' });
  await pool.query('UPDATE mesas SET por_limpiar = false WHERE id = $1', [Number(req.params.id)]);
  res.json({ ok: true });
});

r.put('/mesas/:id', async (req, res) => {
  const negocioId = await negocioDeFila('mesas', req.params.id);
  if (!negocioId) return res.status(404).json({ error: 'No existe' });
  req.body = { ...(req.body || {}), negocio_id: negocioId };
  if (!negocioAcomodar(req, res)) return;
  delete req.body.negocio_id;
  if (req.body.zona_id && await negocioDeFila('zonas', req.body.zona_id) !== negocioId) return res.status(400).json({ error: 'Zona inválida' });
  if (req.body.activo === false) {
    const { rows: [ocupada] } = await pool.query(
      `SELECT 1 FROM cuentas_mesa WHERE estado = 'abierta' AND (mesa_id = $1 OR $1 = ANY(mesas_unidas))`, [Number(req.params.id)]);
    if (ocupada) return res.status(409).json({ error: 'No se puede quitar una mesa con cuenta abierta' });
  }
  const fila = await actualizar('mesas', req.params.id, req.body || {}, ['nombre', 'zona_id', 'capacidad', 'activo']);
  fila ? res.json(fila) : res.status(404).json({ error: 'No existe' });
});

module.exports = r;
