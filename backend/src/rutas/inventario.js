// Proveedores, insumos, conteos de inventario y pedidos.
// Yoni y el encargado de cada negocio pueden usarlo; pagar un pedido desde
// las cuentas (Nequi, Bancolombia, Efectivo) es solo de Yoni. El encargado
// puede pagar contra entrega con la plata de la caja.
const express = require('express');
const { pool, transaccion } = require('../db');
const { autenticar, requiereRol, puedeVerNegocio } = require('../middleware/auth');
const { analizarInsumos, sugerir } = require('../helpers/consumo');
const { hoyColombia } = require('../helpers/fechas');

const r = express.Router();
r.use(autenticar);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIA = 86400000;

class ErrorNegocio extends Error {
  constructor(msg, estado = 400) { super(msg); this.estado = estado; }
}
const h = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof ErrorNegocio) return res.status(e.estado).json({ error: e.message });
    throw e;
  }
};

function negocioPermitido(req) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  if (!id) throw new ErrorNegocio('Elige el negocio');
  if (!puedeVerNegocio(req.usuario, id)) throw new ErrorNegocio('No tienes acceso a este negocio', 403);
  return id;
}

async function filaDeNegocio(tabla, id, req) {
  const { rows: [fila] } = await pool.query(`SELECT * FROM ${tabla} WHERE id = $1`, [id]);
  if (!fila) throw new ErrorNegocio('No existe', 404);
  if (!puedeVerNegocio(req.usuario, fila.negocio_id)) throw new ErrorNegocio('Sin acceso', 403);
  return fila;
}

const num = (v, def = null) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? def : Number(v));
const texto = (v, max = 100) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

// ==================== PROVEEDORES ====================
const CAMPOS_PROVEEDOR = ['nombre', 'contacto', 'telefono', 'modo_pedido', 'cada_dias', 'dias_entrega', 'dias_credito', 'notas', 'activo'];

function limpiarProveedor(b) {
  const p = {};
  if (b.nombre !== undefined) p.nombre = texto(b.nombre);
  if (b.contacto !== undefined) p.contacto = texto(b.contacto);
  if (b.telefono !== undefined) p.telefono = texto(String(b.telefono || '').replace(/[^\d+]/g, ''), 30);
  if (b.modo_pedido !== undefined) p.modo_pedido = b.modo_pedido === 'cuando_se_acabe' ? 'cuando_se_acabe' : 'ciclo';
  for (const k of ['cada_dias', 'dias_entrega', 'dias_credito']) {
    if (b[k] !== undefined) p[k] = Math.max(0, Math.floor(num(b[k], 0)));
  }
  if (p.cada_dias === 0) p.cada_dias = 8;
  if (b.notas !== undefined) p.notas = texto(b.notas, 500);
  if (b.activo !== undefined) p.activo = !!b.activo;
  return p;
}

// Proveedores de un negocio con su deuda, último pedido y si toca pedirles.
async function proveedoresDe(pool, negocioId) {
  const [{ rows: provs }, insumos, { rows: deudas }, { rows: ultimos }] = await Promise.all([
    pool.query('SELECT * FROM proveedores WHERE negocio_id = $1 AND activo ORDER BY nombre', [negocioId]),
    analizarInsumos(pool, negocioId),
    pool.query(
      `SELECT proveedor_id, SUM(total)::float AS deuda, MIN(fecha_limite_pago) AS proxima_fecha, COUNT(*)::int AS pedidos
       FROM pedidos_proveedor WHERE negocio_id = $1 AND estado = 'recibido' AND NOT pagado GROUP BY proveedor_id`, [negocioId]),
    pool.query(
      `SELECT DISTINCT ON (proveedor_id) proveedor_id, id, fecha_pedido, total::float AS total, estado
       FROM pedidos_proveedor WHERE negocio_id = $1 AND estado IN ('pedido', 'recibido')
       ORDER BY proveedor_id, fecha_pedido DESC`, [negocioId]),
  ]);
  const hoy = new Date(hoyColombia() + 'T12:00:00Z').getTime();
  return provs.map(p => {
    const ultimo = ultimos.find(u => u.proveedor_id === p.id) || null;
    const deuda = deudas.find(d => d.proveedor_id === p.id) || null;
    const suyos = insumos.filter(i => i.proveedor_id === p.id);
    const seAcaban = suyos.filter(i => i.bajo_minimo || (i.dias_restantes !== null && i.dias_restantes <= (p.dias_entrega || 0) + 1));
    let proximo = null;
    let diasParaPedir = null;
    if (p.modo_pedido === 'ciclo') {
      if (ultimo) {
        const fechaUlt = new Date(new Date(ultimo.fecha_pedido).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }) + 'T12:00:00Z');
        proximo = new Date(fechaUlt.getTime() + p.cada_dias * DIA).toISOString().slice(0, 10);
        diasParaPedir = Math.round((new Date(proximo + 'T12:00:00Z').getTime() - hoy) / DIA);
      } else {
        diasParaPedir = 0; // nunca se le ha pedido: toca ya
      }
    }
    return {
      ...p,
      insumos: suyos.length,
      ultimo_pedido: ultimo,
      proximo_pedido: proximo,
      dias_para_pedir: diasParaPedir,
      pedido_en_camino: ultimo?.estado === 'pedido',
      se_acaban: seAcaban.map(i => i.nombre),
      toca_pedir: (ultimo?.estado !== 'pedido') && ((diasParaPedir !== null && diasParaPedir <= 0) || seAcaban.length > 0),
      deuda: deuda ? { total: deuda.deuda, proxima_fecha: deuda.proxima_fecha, pedidos: deuda.pedidos } : null,
    };
  });
}

r.get('/proveedores', h(async (req, res) => {
  res.json(await proveedoresDe(pool, negocioPermitido(req)));
}));

r.post('/proveedores', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const p = limpiarProveedor(req.body || {});
  if (!p.nombre) throw new ErrorNegocio('Escribe el nombre del proveedor');
  const campos = Object.keys(p);
  const { rows } = await pool.query(
    `INSERT INTO proveedores (negocio_id, ${campos.join(', ')}) VALUES ($1, ${campos.map((_, i) => '$' + (i + 2)).join(', ')}) RETURNING *`,
    [negocioId, ...campos.map(c => p[c])]
  );
  res.status(201).json(rows[0]);
}));

r.put('/proveedores/:id', h(async (req, res) => {
  await filaDeNegocio('proveedores', req.params.id, req);
  const p = limpiarProveedor(req.body || {});
  const campos = Object.keys(p).filter(c => CAMPOS_PROVEEDOR.includes(c));
  if (!campos.length) throw new ErrorNegocio('Nada que cambiar');
  if (campos.includes('nombre') && !p.nombre) throw new ErrorNegocio('El nombre no puede quedar vacío');
  const { rows } = await pool.query(
    `UPDATE proveedores SET ${campos.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
    [req.params.id, ...campos.map(c => p[c])]
  );
  res.json(rows[0]);
}));

// Lo que conviene pedirle a un proveedor ahora.
r.get('/proveedores/:id/sugerencia', h(async (req, res) => {
  const proveedor = await filaDeNegocio('proveedores', req.params.id, req);
  const insumos = (await analizarInsumos(pool, proveedor.negocio_id)).filter(i => i.proveedor_id === proveedor.id);
  const sugerencias = insumos.map(i => {
    const s = sugerir(i, proveedor);
    return { ...i, cantidad_sugerida: s.cantidad, razon: s.razon, cobertura_dias: s.cobertura };
  });
  sugerencias.sort((a, b) => (b.cantidad_sugerida > 0) - (a.cantidad_sugerida > 0) || a.nombre.localeCompare(b.nombre));
  res.json({ proveedor, sugerencias });
}));

// ==================== INSUMOS ====================
function limpiarInsumo(b) {
  const i = {};
  if (b.nombre !== undefined) i.nombre = texto(b.nombre);
  if (b.categoria !== undefined) i.categoria = texto(b.categoria, 60);
  if (b.proveedor_id !== undefined) i.proveedor_id = num(b.proveedor_id);
  if (b.unidad_base !== undefined) i.unidad_base = texto(b.unidad_base, 15) || 'und';
  if (b.unidad_compra !== undefined) i.unidad_compra = texto(b.unidad_compra, 20) || 'und';
  if (b.factor_compra !== undefined) {
    i.factor_compra = num(b.factor_compra, 1);
    if (!(i.factor_compra > 0)) throw new ErrorNegocio('¿Cuánto trae cada unidad de compra? Debe ser mayor a cero');
  }
  if (b.stock_minimo !== undefined) i.stock_minimo = Math.max(0, num(b.stock_minimo, 0));
  if (b.precio_compra !== undefined) i.precio_compra = num(b.precio_compra);
  if (b.activo !== undefined) i.activo = !!b.activo;
  return i;
}

r.get('/insumos', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  res.json(await analizarInsumos(pool, negocioId));
}));

r.post('/insumos', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const i = limpiarInsumo(req.body || {});
  if (!i.nombre) throw new ErrorNegocio('Escribe el nombre del insumo');
  if (i.proveedor_id) await filaDeNegocio('proveedores', i.proveedor_id, req);
  const campos = Object.keys(i);
  const { rows } = await pool.query(
    `INSERT INTO insumos (negocio_id, ${campos.join(', ')}) VALUES ($1, ${campos.map((_, k) => '$' + (k + 2)).join(', ')}) RETURNING id`,
    [negocioId, ...campos.map(c => i[c])]
  );
  res.status(201).json(rows[0]);
}));

r.put('/insumos/:id', h(async (req, res) => {
  await filaDeNegocio('insumos', req.params.id, req);
  const i = limpiarInsumo(req.body || {});
  const campos = Object.keys(i);
  if (!campos.length) throw new ErrorNegocio('Nada que cambiar');
  if (campos.includes('nombre') && !i.nombre) throw new ErrorNegocio('El nombre no puede quedar vacío');
  if (i.proveedor_id) await filaDeNegocio('proveedores', i.proveedor_id, req);
  await pool.query(
    `UPDATE insumos SET ${campos.map((c, k) => `${c} = $${k + 2}`).join(', ')} WHERE id = $1`,
    [req.params.id, ...campos.map(c => i[c])]
  );
  res.json({ ok: true });
}));

// ==================== CONTEOS ====================
r.get('/conteos', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const { rows } = await pool.query(
    `SELECT c.id, c.fecha, c.notas, u.nombre AS usuario, COUNT(cd.insumo_id)::int AS insumos
     FROM conteos_inventario c LEFT JOIN usuarios u ON u.id = c.usuario_id
     LEFT JOIN conteo_detalle cd ON cd.conteo_id = c.id
     WHERE c.negocio_id = $1 GROUP BY c.id, u.nombre ORDER BY c.fecha DESC LIMIT 30`, [negocioId]);
  res.json(rows);
}));

// items = [{ insumo_id, cantidad }] en unidad base. Se puede contar solo
// una parte del inventario; lo que no se cuenta conserva su conteo anterior.
r.post('/conteos', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const items = (req.body.items || []).filter(it => it && num(it.cantidad) !== null && num(it.cantidad) >= 0);
  if (!items.length) throw new ErrorNegocio('Escribe al menos una cantidad');
  const uuid = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  await transaccion(async db => {
    const { rows } = await db.query(
      `INSERT INTO conteos_inventario (negocio_id, usuario_id, notas, client_uuid, fecha)
       VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now())) ON CONFLICT (client_uuid) DO NOTHING RETURNING id`,
      [negocioId, req.usuario.id, texto(req.body.notas, 500), uuid, req.body.fecha || null]);
    if (!rows[0]) return res.json({ duplicado: true });
    const { rows: validos } = await db.query(
      'SELECT id FROM insumos WHERE negocio_id = $1 AND id = ANY($2::int[])', [negocioId, items.map(i => Number(i.insumo_id))]);
    const ok = new Set(validos.map(v => v.id));
    const filtrados = items.filter(i => ok.has(Number(i.insumo_id)));
    await db.query(
      `INSERT INTO conteo_detalle (conteo_id, insumo_id, cantidad)
       SELECT $1, x.insumo_id, x.cantidad FROM unnest($2::int[], $3::numeric[]) AS x(insumo_id, cantidad)
       ON CONFLICT DO NOTHING`,
      [rows[0].id, filtrados.map(i => Number(i.insumo_id)), filtrados.map(i => num(i.cantidad))]);
    res.status(201).json({ id: rows[0].id, insumos: filtrados.length });
  });
}));

// ==================== PEDIDOS ====================
async function detallePedido(db, id) {
  const { rows: [pedido] } = await db.query(
    `SELECT pe.*, pe.total::float AS total, pr.nombre AS proveedor, pr.telefono, pr.dias_credito, n.nombre AS negocio
     FROM pedidos_proveedor pe JOIN proveedores pr ON pr.id = pe.proveedor_id JOIN negocios n ON n.id = pe.negocio_id
     WHERE pe.id = $1`, [id]);
  if (!pedido) return null;
  const { rows: items } = await db.query(
    `SELECT pd.id, pd.insumo_id, i.nombre, i.unidad_compra, i.unidad_base, i.factor_compra::float AS factor_compra,
            pd.cantidad_compra::float AS cantidad_compra, pd.cantidad_recibida::float AS cantidad_recibida,
            pd.precio_unitario::float AS precio_unitario
     FROM pedido_detalle pd JOIN insumos i ON i.id = pd.insumo_id WHERE pd.pedido_id = $1 ORDER BY i.nombre`, [id]);
  return { ...pedido, items };
}

r.get('/pedidos', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const params = [negocioId];
  let filtro = '';
  if (['pedido', 'recibido', 'cancelado'].includes(req.query.estado)) {
    params.push(req.query.estado);
    filtro = ` AND pe.estado = $2`;
  }
  const { rows } = await pool.query(
    `SELECT pe.id, pe.proveedor_id, pr.nombre AS proveedor, pe.estado, pe.fecha_pedido, pe.fecha_recibido,
            pe.fecha_limite_pago, pe.total::float AS total, pe.pagado, pe.fecha_pago,
            (SELECT COUNT(*)::int FROM pedido_detalle pd WHERE pd.pedido_id = pe.id) AS items
     FROM pedidos_proveedor pe JOIN proveedores pr ON pr.id = pe.proveedor_id
     WHERE pe.negocio_id = $1 AND pe.estado <> 'borrador' ${filtro}
     ORDER BY (pe.estado = 'pedido') DESC, (pe.estado = 'recibido' AND NOT pe.pagado) DESC, pe.fecha_pedido DESC
     LIMIT 60`, params);
  res.json(rows);
}));

// Lo que se le debe a los proveedores (todos los negocios que puede ver).
r.get('/pedidos/por-pagar', h(async (req, res) => {
  const params = [];
  let filtro = '';
  if (req.usuario.rol !== 'admin' && req.usuario.negocio_id) {
    params.push(req.usuario.negocio_id);
    filtro = ' AND pe.negocio_id = $1';
  }
  const { rows } = await pool.query(
    `SELECT pe.id, pe.negocio_id, n.nombre AS negocio, n.color, pr.nombre AS proveedor, pe.total::float AS total,
            pe.fecha_recibido, pe.fecha_limite_pago,
            (pe.fecha_limite_pago - (now() AT TIME ZONE 'America/Bogota')::date) AS dias
     FROM pedidos_proveedor pe JOIN proveedores pr ON pr.id = pe.proveedor_id JOIN negocios n ON n.id = pe.negocio_id
     WHERE pe.estado = 'recibido' AND NOT pe.pagado ${filtro}
     ORDER BY pe.fecha_limite_pago NULLS FIRST, pe.fecha_recibido`, params);
  res.json(rows);
}));

r.get('/pedidos/:id', h(async (req, res) => {
  const pedido = await detallePedido(pool, req.params.id);
  if (!pedido) throw new ErrorNegocio('No existe', 404);
  if (!puedeVerNegocio(req.usuario, pedido.negocio_id)) throw new ErrorNegocio('Sin acceso', 403);
  res.json(pedido);
}));

// items = [{ insumo_id, cantidad_compra, precio_unitario? }]
r.post('/pedidos', h(async (req, res) => {
  const negocioId = negocioPermitido(req);
  const proveedor = await filaDeNegocio('proveedores', req.body.proveedor_id, req);
  if (proveedor.negocio_id !== negocioId) throw new ErrorNegocio('Ese proveedor es de otro negocio');
  const items = (req.body.items || []).filter(i => num(i.cantidad_compra) > 0);
  if (!items.length) throw new ErrorNegocio('El pedido no tiene nada');
  const uuid = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  await transaccion(async db => {
    const { rows } = await db.query(
      `INSERT INTO pedidos_proveedor (negocio_id, proveedor_id, estado, fecha_pedido, notas, usuario_id, client_uuid)
       VALUES ($1, $2, 'pedido', COALESCE($3::timestamptz, now()), $4, $5, $6)
       ON CONFLICT (client_uuid) DO NOTHING RETURNING id`,
      [negocioId, proveedor.id, req.body.fecha || null, texto(req.body.notas, 500), req.usuario.id, uuid]);
    if (!rows[0]) return res.json({ duplicado: true });
    const pedidoId = rows[0].id;
    const { rows: insumos } = await db.query(
      'SELECT id, precio_compra::float AS precio FROM insumos WHERE negocio_id = $1 AND id = ANY($2::int[])',
      [negocioId, items.map(i => Number(i.insumo_id))]);
    let total = 0;
    for (const it of items) {
      const ins = insumos.find(x => x.id === Number(it.insumo_id));
      if (!ins) continue;
      const precio = num(it.precio_unitario) ?? ins.precio ?? 0;
      total += precio * num(it.cantidad_compra);
      await db.query(
        `INSERT INTO pedido_detalle (pedido_id, insumo_id, cantidad_compra, precio_unitario) VALUES ($1, $2, $3, $4)`,
        [pedidoId, ins.id, num(it.cantidad_compra), precio]);
    }
    await db.query('UPDATE pedidos_proveedor SET total = $2 WHERE id = $1', [pedidoId, total]);
    res.status(201).json({ id: pedidoId, total });
  });
}));

// Pagar: desde una cuenta (Yoni) o desde la caja abierta (encargado o Yoni).
async function pagarPedido(db, req, pedido, { cuenta_id, desde_caja }) {
  if (pedido.pagado) return { ya_pagado: true };
  if (pedido.estado !== 'recibido') throw new ErrorNegocio('Primero hay que recibir el pedido');
  const monto = Number(pedido.total);
  if (!(monto > 0)) throw new ErrorNegocio('El pedido no tiene valor');
  const nombreProv = (await db.query('SELECT nombre FROM proveedores WHERE id = $1', [pedido.proveedor_id])).rows[0].nombre;
  const { rows: [cat] } = await db.query(`SELECT id FROM categorias_movimiento WHERE nombre = 'Proveedores' AND tipo = 'egreso'`);

  if (desde_caja) {
    const { rows: [turno] } = await db.query(
      `SELECT id FROM turnos_caja WHERE negocio_id = $1 AND estado = 'abierto'`, [pedido.negocio_id]);
    if (!turno) throw new ErrorNegocio('La caja no está abierta: no se puede pagar con plata de la caja');
    await db.query(
      `INSERT INTO gastos_caja (turno_caja_id, monto, descripcion, categoria_id, usuario_id, pedido_proveedor_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [turno.id, monto, `Pedido ${nombreProv}`.slice(0, 200), cat?.id || null, req.usuario.id, pedido.id]);
  } else {
    if (req.usuario.rol !== 'admin') throw new ErrorNegocio('Solo Yoni paga desde las cuentas', 403);
    if (!cuenta_id) throw new ErrorNegocio('Elige con qué cuenta pagas');
    await db.query(
      `INSERT INTO movimientos (tipo, monto, cuenta_id, negocio_id, categoria_id, descripcion, pedido_proveedor_id, usuario_id)
       VALUES ('egreso', $1, $2, $3, $4, $5, $6, $7)`,
      [monto, cuenta_id, pedido.negocio_id, cat?.id || null, `Pedido ${nombreProv}`.slice(0, 200), pedido.id, req.usuario.id]);
  }
  await db.query('UPDATE pedidos_proveedor SET pagado = true, fecha_pago = now() WHERE id = $1', [pedido.id]);
  return { ok: true };
}

// Al recibir se confirman cantidades y precios (pueden cambiar respecto a
// lo pedido). items = [{ id, cantidad_recibida, precio_unitario }].
r.post('/pedidos/:id/recibir', h(async (req, res) => {
  await transaccion(async db => {
    const { rows: [pedido] } = await db.query('SELECT * FROM pedidos_proveedor WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!pedido) throw new ErrorNegocio('No existe', 404);
    if (!puedeVerNegocio(req.usuario, pedido.negocio_id)) throw new ErrorNegocio('Sin acceso', 403);
    if (pedido.estado === 'recibido') return res.json({ ok: true, ya_recibido: true });
    if (pedido.estado !== 'pedido') throw new ErrorNegocio('Este pedido no se puede recibir');

    const cambios = new Map((req.body.items || []).map(i => [Number(i.id), i]));
    const { rows: items } = await db.query(
      'SELECT id, insumo_id, cantidad_compra::float AS cantidad_compra, precio_unitario::float AS precio_unitario FROM pedido_detalle WHERE pedido_id = $1',
      [pedido.id]);
    let total = 0;
    for (const it of items) {
      const c = cambios.get(it.id) || {};
      const cantidad = num(c.cantidad_recibida, it.cantidad_compra);
      const precio = num(c.precio_unitario, it.precio_unitario);
      total += Math.max(0, cantidad) * precio;
      await db.query('UPDATE pedido_detalle SET cantidad_recibida = $2, precio_unitario = $3 WHERE id = $1',
        [it.id, Math.max(0, cantidad), precio]);
      if (precio > 0) await db.query('UPDATE insumos SET precio_compra = $2 WHERE id = $1', [it.insumo_id, precio]);
    }
    const { rows: [prov] } = await db.query('SELECT dias_credito FROM proveedores WHERE id = $1', [pedido.proveedor_id]);
    await db.query(
      `UPDATE pedidos_proveedor SET estado = 'recibido', fecha_recibido = now(), total = $2,
         fecha_limite_pago = ((now() AT TIME ZONE 'America/Bogota')::date + $3::int)
       WHERE id = $1`, [pedido.id, total, prov.dias_credito || 0]);

    let pago = null;
    if (req.body.pagar && (req.body.pagar.cuenta_id || req.body.pagar.desde_caja)) {
      const { rows: [actualizado] } = await db.query('SELECT * FROM pedidos_proveedor WHERE id = $1', [pedido.id]);
      pago = await pagarPedido(db, req, actualizado, req.body.pagar);
    }
    res.json({ ok: true, total, pago });
  });
}));

r.post('/pedidos/:id/pagar', h(async (req, res) => {
  await transaccion(async db => {
    const { rows: [pedido] } = await db.query('SELECT * FROM pedidos_proveedor WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!pedido) throw new ErrorNegocio('No existe', 404);
    if (!puedeVerNegocio(req.usuario, pedido.negocio_id)) throw new ErrorNegocio('Sin acceso', 403);
    res.json(await pagarPedido(db, req, pedido, req.body || {}));
  });
}));

r.post('/pedidos/:id/cancelar', h(async (req, res) => {
  const pedido = await filaDeNegocio('pedidos_proveedor', req.params.id, req);
  if (pedido.estado !== 'pedido') throw new ErrorNegocio('Solo se cancela un pedido que no ha llegado');
  await pool.query(`UPDATE pedidos_proveedor SET estado = 'cancelado' WHERE id = $1`, [pedido.id]);
  res.json({ ok: true });
}));

module.exports = r;
module.exports.proveedoresDe = proveedoresDe;
