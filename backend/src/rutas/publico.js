// Menú QR: lo que ve el cliente al escanear el código de su mesa. No pide
// login; el token del QR identifica la mesa. Si el negocio recibe pedidos
// por QR, el cliente puede pedir (llega "por confirmar" a la barra),
// llamar al mesero y pedir la cuenta.
const express = require('express');
const crypto = require('crypto');
const { pool, transaccion } = require('../db');

const { avisar } = require('../helpers/notificaciones');
const { conOpciones, soloConPrecio, armarLinea, ErrorLinea } = require('../helpers/platos');

// Carta pública: solo lo que ya tiene precio, y las categorías que quedan con algo.
async function cartaConPrecio(cats, items) {
  const conPrecio = soloConPrecio(await conOpciones(pool, items));
  return { categorias: cats.filter(c => conPrecio.some(i => i.categoria_id === c.id)), items: conPrecio };
}
const { menuDeHoy } = require('./dia');
const { disenoCarta } = require('../helpers/carta');
const { datosDomicilio, costoEnvio, agregarEnvio } = require('../helpers/domicilio');

const r = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Límite sencillo por mesa para que nadie llene la barra de pedidos.
const recientes = new Map();
function permitido(clave, maximo, ventanaMs) {
  const ahora = Date.now();
  const lista = (recientes.get(clave) || []).filter(t => ahora - t < ventanaMs);
  if (lista.length >= maximo) { recientes.set(clave, lista); return false; }
  lista.push(ahora);
  recientes.set(clave, lista);
  if (recientes.size > 5000) recientes.clear();
  return true;
}

// uuid estable para cada línea de un pedido (reenviar no lo duplica).
function uuidLinea(base, i) {
  const h = crypto.createHash('md5').update(`${base}:${i}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function mesaPorToken(db, token, bloquear = false) {
  if (typeof token !== 'string' || !/^[0-9a-z]{8,40}$/i.test(token)) return null;
  const { rows: [m] } = await db.query(
    `SELECT m.id, m.nombre, m.negocio_id, z.nombre AS zona, n.nombre AS negocio, n.tipo, n.color, n.pedidos_qr, n.llamar_qr
     FROM mesas m JOIN negocios n ON n.id = m.negocio_id LEFT JOIN zonas z ON z.id = m.zona_id
     WHERE m.qr_token = $1 AND m.activo AND n.activo ${bloquear ? 'FOR UPDATE OF m' : ''}`, [token]);
  return m || null;
}

const turnoAbierto = async (db, negocioId) =>
  (await db.query(`SELECT id FROM turnos_caja WHERE negocio_id = $1 AND estado = 'abierto'`, [negocioId])).rows[0] || null;

async function cuentaDeMesa(db, mesaId) {
  const { rows: [c] } = await db.query(
    `SELECT id, anticipo::float AS anticipo, consumo_minimo::float AS consumo_minimo FROM cuentas_mesa
     WHERE (mesa_id = $1 OR $1 = ANY(mesas_unidas)) AND estado = 'abierta' ORDER BY id DESC LIMIT 1`, [mesaId]);
  if (!c) return null;
  const { rows: items } = await db.query(
    `SELECT nombre, precio::float AS precio, cantidad, estado, notas, opciones FROM cuenta_items
     WHERE cuenta_id = $1 AND estado <> 'anulado' ORDER BY id`, [c.id]);
  const total = items.filter(i => i.estado !== 'por_confirmar').reduce((a, i) => a + i.precio * i.cantidad, 0);
  return { items, total, anticipo: c.anticipo, consumo_minimo: c.consumo_minimo };
}

// Foto de un plato. La dirección lleva ?v= con la fecha de la foto, así que
// el celular puede guardarla para siempre: si la cambian, cambia la dirección.
r.get('/fotos/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(404).end();
  const { rows } = await pool.query('SELECT imagen, tipo FROM menu_fotos WHERE item_id = $1', [id]);
  if (!rows[0]) return res.status(404).end();
  res.set({ 'Content-Type': rows[0].tipo, 'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300' });
  res.send(rows[0].imagen);
});


const EVENTO_HOY = `SELECT nombre, descripcion, cobra_cover, cover::float AS cover, to_char(hora, 'HH24:MI') AS hora FROM eventos
  WHERE negocio_id = $1 AND activo AND fecha = (now() AT TIME ZONE 'America/Bogota' - interval '6 hours')::date LIMIT 1`;

// Portada y logo de la carta.
r.get('/imagen/:negocio/:tipo', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT imagen, mime FROM negocio_imagenes WHERE negocio_id = $1 AND tipo = $2',
    [Number(req.params.negocio) || 0, String(req.params.tipo)]);
  if (!f) return res.status(404).end();
  res.set({ 'Content-Type': f.mime, 'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300' });
  res.send(f.imagen);
});

// Carta para ver (enlace fijo para redes y WhatsApp): no recibe pedidos.
r.get('/carta/:token', async (req, res) => {
  const token = req.params.token;
  if (!/^[0-9a-z]{8,40}$/i.test(token)) return res.status(404).json({ error: 'Esta carta no existe' });
  const { rows: [n] } = await pool.query('SELECT id, nombre, tipo, color FROM negocios WHERE carta_token = $1 AND activo', [token]);
  if (!n) return res.status(404).json({ error: 'Esta carta no existe' });
  const [cats, items, dia, evento] = await Promise.all([
    pool.query('SELECT id, nombre, destino, adiciones FROM menu_categorias WHERE negocio_id = $1 AND activo ORDER BY orden, nombre', [n.id]),
    pool.query(
      `SELECT id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible,
              (SELECT f.credito FROM menu_fotos f WHERE f.item_id = menu_items.id) AS foto_credito
       FROM menu_items WHERE negocio_id = $1 AND activo AND visible_publico ORDER BY orden, nombre`, [n.id]),
    menuDeHoy(n.id),
    pool.query(EVENTO_HOY, [n.id]),
  ]);
  res.set('Cache-Control', 'no-store').json({
    negocio: { nombre: n.nombre, tipo: n.tipo, color: n.color },
    solo_ver: true,
    pedidos_qr: false,
    recibe_pedidos: false,
    menu_dia: dia || '',
    evento: evento.rows[0] || null,
    carta: await disenoCarta(pool, n.id),
    ...(await cartaConPrecio(cats.rows, items.rows)),
    cuenta: null,
  });
});

r.get('/mesa/:token', async (req, res) => {
  const mesa = await mesaPorToken(pool, req.params.token);
  if (!mesa) return res.status(404).json({ error: 'Este código no corresponde a ninguna mesa' });
  const [cats, items, evento, turno] = await Promise.all([
    pool.query('SELECT id, nombre, destino, adiciones FROM menu_categorias WHERE negocio_id = $1 AND activo ORDER BY orden, nombre', [mesa.negocio_id]),
    pool.query(
      `SELECT id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible,
              (SELECT f.credito FROM menu_fotos f WHERE f.item_id = menu_items.id) AS foto_credito
       FROM menu_items WHERE negocio_id = $1 AND activo AND visible_publico ORDER BY orden, nombre`, [mesa.negocio_id]),
    pool.query(EVENTO_HOY, [mesa.negocio_id]),
    turnoAbierto(pool, mesa.negocio_id),
  ]);
  const recibe = mesa.pedidos_qr && !!turno;
  res.set('Cache-Control', 'no-store').json({
    negocio: { nombre: mesa.negocio, tipo: mesa.tipo, color: mesa.color },
    mesa: { nombre: mesa.nombre, zona: mesa.zona },
    pedidos_qr: mesa.pedidos_qr,
    llamar_qr: mesa.llamar_qr,
    recibe_pedidos: recibe,
    evento: evento.rows[0] || null,
    carta: await disenoCarta(pool, mesa.negocio_id),
    ...(await cartaConPrecio(cats.rows, items.rows)),
    cuenta: recibe || (mesa.llamar_qr && turno) ? await cuentaDeMesa(pool, mesa.id) : null,
  });
});

// items = [{ menu_item_id, cantidad, notas? }], client_uuid
r.post('/mesa/:token/pedido', async (req, res) => {
  const lineas = Array.isArray(req.body.items) ? req.body.items.slice(0, 20) : [];
  const base = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  if (!base) return res.status(400).json({ error: 'Pedido inválido' });
  if (!lineas.length) return res.status(400).json({ error: 'El pedido está vacío' });
  if (!permitido('p:' + req.params.token, 8, 10 * 60000)) {
    return res.status(429).json({ error: 'Muchos pedidos seguidos. Espera un momento o llama al mesero.' });
  }

  await transaccion(async db => {
    const mesa = await mesaPorToken(db, req.params.token, true);
    if (!mesa) return res.status(404).json({ error: 'Mesa no encontrada' });
    if (!mesa.pedidos_qr) return res.status(400).json({ error: 'Aquí se pide directamente al mesero' });
    const turno = await turnoAbierto(db, mesa.negocio_id);
    if (!turno) return res.status(400).json({ error: 'Todavía no estamos recibiendo pedidos' });

    // ¿Ya llegó este mismo pedido? (reenvío)
    const { rows: [ya] } = await db.query('SELECT 1 FROM cuenta_items WHERE client_uuid = $1', [uuidLinea(base, 0)]);
    if (ya) return res.json({ ok: true, duplicado: true });

    // Cada línea se arma con su presentación, lo que quitó y las adiciones.
    const validas = [];
    for (const l of lineas) {
      try { validas.push(await armarLinea(db, mesa.negocio_id, { ...l, cantidad: Math.min(20, Number(l.cantidad) || 1) }, { publico: true })); }
      catch (e) { if (!(e instanceof ErrorLinea)) throw e; }
    }
    if (!validas.length) return res.status(400).json({ error: 'Lo que pediste ya no está disponible' });

    let { rows: [cuenta] } = await db.query(
      `SELECT id FROM cuentas_mesa WHERE (mesa_id = $1 OR $1 = ANY(mesas_unidas)) AND estado = 'abierta' ORDER BY id DESC LIMIT 1`, [mesa.id]);
    if (!cuenta) {
      ({ rows: [cuenta] } = await db.query(
        `INSERT INTO cuentas_mesa (negocio_id, turno_caja_id, mesa_id, tipo) VALUES ($1, $2, $3, 'mesa') RETURNING id`,
        [mesa.negocio_id, turno.id, mesa.id]));
      await db.query('UPDATE mesas SET por_limpiar = false WHERE id = $1', [mesa.id]);
    }
    for (const [i, l] of validas.entries()) {
      await db.query(
        `INSERT INTO cuenta_items (cuenta_id, menu_item_id, nombre, precio, cantidad, notas, estado, origen, client_uuid, presentacion_id, opciones)
         VALUES ($1, $2, $3, $4, $5, $6, 'por_confirmar', 'qr', $7, $8, $9)`,
        [cuenta.id, l.menu_item_id, l.nombre, l.precio, l.cantidad, l.notas, uuidLinea(base, i),
         l.presentacion_id, l.opciones ? JSON.stringify(l.opciones) : null]);
    }
    avisar({ negocio: mesa.negocio_id }, {
      titulo: `Mesa ${mesa.nombre} pidió por QR`,
      cuerpo: validas.map(l => `${l.cantidad}× ${l.nombre}`).join(', ') + '. Confírmalo en Pedidos.',
      url: '/barra', etiqueta: `qr-${mesa.id}`, urgente: true, ttl: 1800,
    });
    res.status(201).json({ ok: true, lineas: validas.length, omitidas: lineas.length - validas.length });
  });
});

r.post('/mesa/:token/llamar', async (req, res) => {
  const motivo = req.body.motivo === 'cuenta' ? 'cuenta' : 'mesero';
  const mesa = await mesaPorToken(pool, req.params.token);
  if (!mesa) return res.status(404).json({ error: 'Mesa no encontrada' });
  if (!mesa.llamar_qr) return res.status(400).json({ error: 'Llama al mesero con la mano 🙂' });
  if (!permitido('l:' + req.params.token, 6, 10 * 60000)) return res.status(429).json({ error: 'Ya avisamos, ya vamos 🙏' });
  const { rows: [ya] } = await pool.query(
    `SELECT id FROM llamados WHERE mesa_id = $1 AND motivo = $2 AND atendido_en IS NULL`, [mesa.id, motivo]);
  if (!ya) {
    await pool.query('INSERT INTO llamados (negocio_id, mesa_id, motivo) VALUES ($1, $2, $3)', [mesa.negocio_id, mesa.id, motivo]);
    avisar({ negocio: mesa.negocio_id }, {
      titulo: motivo === 'cuenta' ? `Mesa ${mesa.nombre} pide la cuenta` : `Mesa ${mesa.nombre} llama al mesero`,
      cuerpo: mesa.zona ? `Zona ${mesa.zona}` : '', url: '/barra', etiqueta: `llamado-${mesa.id}`, urgente: true, ttl: 900,
    });
  }
  res.json({ ok: true });
});

// ---------- domicilios por enlace ----------
// Sebastián le pasa el enlace por WhatsApp a quien escribe: ve el menú del
// día y toda la carta, arma el pedido y deja sus datos. Llega "por
// confirmar" a Pedidos, igual que un pedido por QR.
async function negocioDomicilio(db, token) {
  if (typeof token !== 'string' || !/^[0-9a-f]{12,40}$/i.test(token)) return null;
  const { rows: [n] } = await db.query(
    'SELECT id, nombre, tipo, color FROM negocios WHERE domicilio_token = $1 AND activo', [token]);
  return n || null;
}

r.get('/domicilio/:token', async (req, res) => {
  const n = await negocioDomicilio(pool, req.params.token);
  if (!n) return res.status(404).json({ error: 'Este enlace ya no sirve. Pídenos el nuevo por WhatsApp.' });
  const [cats, items, dia, turno] = await Promise.all([
    pool.query('SELECT id, nombre, destino, adiciones FROM menu_categorias WHERE negocio_id = $1 AND activo ORDER BY orden, nombre', [n.id]),
    pool.query(
      `SELECT id, categoria_id, nombre, descripcion, precio::float AS precio, foto_url, disponible,
              (SELECT f.credito FROM menu_fotos f WHERE f.item_id = menu_items.id) AS foto_credito
       FROM menu_items WHERE negocio_id = $1 AND activo AND visible_publico ORDER BY orden, nombre`, [n.id]),
    menuDeHoy(n.id),
    turnoAbierto(pool, n.id),
  ]);
  res.set('Cache-Control', 'no-store').json({
    negocio: { nombre: n.nombre, tipo: n.tipo, color: n.color },
    domicilio: true,
    pedidos_qr: true,
    recibe_pedidos: !!turno,
    menu_dia: dia || '',
    carta: await disenoCarta(pool, n.id),
    ...(await cartaConPrecio(cats.rows, items.rows)),
    cuenta: null,
  });
});

// { client_uuid, items, nombre, telefono, direccion, pago, notas }
r.post('/domicilio/:token/pedido', async (req, res) => {
  const lineas = Array.isArray(req.body.items) ? req.body.items.slice(0, 30) : [];
  const base = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  const d = datosDomicilio(req.body);
  const nombre = d.nombre;
  if (!base) return res.status(400).json({ error: 'Pedido inválido' });
  if (!lineas.length) return res.status(400).json({ error: 'El pedido está vacío' });
  if (!d.nombre) return res.status(400).json({ error: 'Escribe tu nombre' });
  if ((d.telefono || '').replace(/\D/g, '').length < 10) return res.status(400).json({ error: 'Escribe tu celular completo (10 números)' });
  if (d.entrega === 'domicilio' && !d.direccion) return res.status(400).json({ error: 'Escribe la dirección' });
  if (d.entrega === 'domicilio' && !d.barrio) return res.status(400).json({ error: 'Escribe el barrio o la vereda' });
  if (!d.pago_previsto) return res.status(400).json({ error: 'Elige cómo vas a pagar' });
  if (!permitido('d:' + req.ip, 5, 10 * 60000)) return res.status(429).json({ error: 'Muchos pedidos seguidos. Escríbenos por WhatsApp.' });

  await transaccion(async db => {
    const n = await negocioDomicilio(db, req.params.token);
    if (!n) return res.status(404).json({ error: 'Enlace inválido' });
    const turno = await turnoAbierto(db, n.id);
    if (!turno) return res.status(400).json({ error: 'En este momento no estamos recibiendo pedidos. Escríbenos por WhatsApp.' });
    const { rows: [ya] } = await db.query('SELECT 1 FROM cuentas_mesa WHERE client_uuid = $1', [base]);
    if (ya) return res.json({ ok: true, duplicado: true });

    const validas = [];
    for (const l of lineas) {
      try { validas.push(await armarLinea(db, n.id, { ...l, cantidad: Math.min(20, Number(l.cantidad) || 1) }, { publico: true })); }
      catch (e) { if (!(e instanceof ErrorLinea)) throw e; }
    }
    if (!validas.length) return res.status(400).json({ error: 'Lo que pediste ya no está disponible' });

    const subtotal = validas.reduce((a, l) => a + l.precio * l.cantidad, 0);
    const envio = d.entrega === 'domicilio' ? await costoEnvio(db, n.id) : 0;
    if (d.paga_con && d.paga_con < subtotal + envio) return res.status(400).json({ error: `Con ${d.paga_con.toLocaleString('es-CO')} no alcanza: el total es ${(subtotal + envio).toLocaleString('es-CO')}` });
    const { rows: [cuenta] } = await db.query(
      `INSERT INTO cuentas_mesa (negocio_id, turno_caja_id, nombre, tipo, telefono, direccion, pago_previsto, origen, client_uuid,
         barrio, referencia, paga_con, para_cuando, notas_domicilio, entrega)
       VALUES ($1, $2, $3, 'domicilio', $4, $5, $6, 'enlace', $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [n.id, turno.id, nombre, d.telefono, d.direccion, d.pago_previsto, base, d.barrio, d.referencia, d.paga_con, d.para_cuando, d.notas_domicilio, d.entrega]);
    await agregarEnvio(db, cuenta.id, envio);
    for (const [i, l] of validas.entries()) {
      await db.query(
        `INSERT INTO cuenta_items (cuenta_id, menu_item_id, nombre, precio, cantidad, notas, estado, origen, client_uuid, presentacion_id, opciones)
         VALUES ($1, $2, $3, $4, $5, $6, 'por_confirmar', 'qr', $7, $8, $9)`,
        [cuenta.id, l.menu_item_id, l.nombre, l.precio, l.cantidad, l.notas, uuidLinea(base, i),
         l.presentacion_id, l.opciones ? JSON.stringify(l.opciones) : null]);
    }
    avisar({ negocio: n.id }, {
      titulo: d.entrega === 'recoger' ? `🛍️ Pedido para recoger: ${nombre}` : `🛵 Domicilio nuevo: ${nombre}`,
      cuerpo: validas.map(l => `${l.cantidad}× ${l.nombre}`).join(', ') + '. Confírmalo en Pedidos.',
      url: '/barra', etiqueta: `dom-${cuenta.id}`, urgente: true, ttl: 3600,
    });
    const total = subtotal + envio;
    res.status(201).json({ ok: true, total, subtotal, envio, lineas: validas.length, omitidas: lineas.length - validas.length });
  });
});

module.exports = r;
