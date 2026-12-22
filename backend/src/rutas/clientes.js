// Clientes de cada negocio: lo que deben (fiado), sus abonos y su historia.
// Lo manejan el encargado y Yoni; el mesero no (no ve plata).
const express = require('express');
const { pool, transaccion } = require('../db');
const { autenticar, puedeVerNegocio, requiereRol } = require('../middleware/auth');
const { UUID_RE, texto, SALDO, saldoDe, crearCliente } = require('../helpers/clientes');

const r = express.Router();
const permiso = [autenticar, requiereRol('admin', 'encargado')];

class ErrorCliente extends Error {
  constructor(msg, estado = 400) { super(msg); this.estado = estado; }
}
const h = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof ErrorCliente) return res.status(e.estado).json({ error: e.message });
    throw e;
  }
};
const plata = n => '$' + Math.round(n).toLocaleString('es-CO');

function negocioDe(req) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  if (!id) throw new ErrorCliente('Elige el negocio');
  if (!puedeVerNegocio(req.usuario, id)) throw new ErrorCliente('No tienes acceso a este negocio', 403);
  return id;
}
async function buscarCliente(db, req, bloquear = false) {
  if (!/^\d{1,9}$/.test(req.params.id)) throw new ErrorCliente('No existe', 404);
  const { rows: [c] } = await db.query(`SELECT * FROM clientes WHERE id = $1 ${bloquear ? 'FOR UPDATE' : ''}`, [req.params.id]);
  if (!c || !puedeVerNegocio(req.usuario, c.negocio_id)) throw new ErrorCliente('Ese cliente no existe', 404);
  return c;
}

r.get('/clientes', permiso, h(async (req, res) => {
  const negocioId = negocioDe(req);
  const { rows } = await pool.query(
    `SELECT c.id, c.nombre, c.telefono, c.notas, ${SALDO} AS saldo,
            MAX(m.creado_en) FILTER (WHERE m.tipo = 'fiado' AND NOT m.anulado) AS ultimo_fiado,
            MAX(m.creado_en) FILTER (WHERE m.tipo = 'abono' AND NOT m.anulado) AS ultimo_abono
     FROM clientes c LEFT JOIN cliente_movimientos m ON m.cliente_id = c.id
     WHERE c.negocio_id = $1 AND c.activo GROUP BY c.id ORDER BY lower(c.nombre), c.id`, [negocioId]);
  res.set('Cache-Control', 'no-store').json(rows);
}));

r.post('/clientes', permiso, h(async (req, res) => {
  const c = await crearCliente(pool, negocioDe(req), req.body, req.usuario.id);
  if (!c) throw new ErrorCliente('Escribe el nombre del cliente');
  res.status(201).json({ id: c.id, nombre: c.nombre, telefono: c.telefono });
}));

r.put('/clientes/:id', permiso, h(async (req, res) => {
  const c = await buscarCliente(pool, req);
  const nombre = texto(req.body.nombre, 80);
  if (!nombre) throw new ErrorCliente('Escribe el nombre del cliente');
  await pool.query('UPDATE clientes SET nombre = $2, telefono = $3, notas = $4 WHERE id = $1',
    [c.id, nombre, texto(req.body.telefono, 30), texto(req.body.notas, 300)]);
  res.json({ ok: true });
}));

// Sacarlo de la lista (su historia queda guardada). Solo si no debe.
r.post('/clientes/:id/quitar', permiso, h(async (req, res) => {
  await transaccion(async db => {
    const c = await buscarCliente(db, req, true);
    const saldo = await saldoDe(db, c.id);
    if (saldo > 0.5) throw new ErrorCliente(`${c.nombre} todavía debe ${plata(saldo)}`);
    await db.query('UPDATE clientes SET activo = false WHERE id = $1', [c.id]);
    res.json({ ok: true });
  });
}));

// La cuenta del cliente: cada fiado con sus platos y cada abono.
r.get('/clientes/:id', permiso, h(async (req, res) => {
  const c = await buscarCliente(pool, req);
  const { rows } = await pool.query(
    `SELECT m.id, m.tipo, m.monto::float AS monto, m.metodo, m.nota, m.creado_en, m.anulado, m.cuenta_id,
            m.movimiento_id IS NOT NULL AS directo, u.nombre AS usuario, t.estado AS turno_estado,
            CASE WHEN c.id IS NOT NULL THEN COALESCE(me.nombre, c.nombre, 'Para llevar') END AS donde,
            c.tipo = 'domicilio' AS domicilio, c.descuento::float AS descuento, c.anticipo::float AS anticipo,
            (SELECT json_agg(json_build_object('id', i.id, 'nombre', i.nombre, 'precio', i.precio::float, 'cantidad', i.cantidad,
                'notas', i.notas, 'opciones', i.opciones) ORDER BY i.id)
              FROM cuenta_items i WHERE i.cuenta_id = c.id AND i.estado NOT IN ('anulado', 'por_confirmar')) AS items,
            (SELECT json_agg(p) FROM (SELECT metodo, SUM(monto)::float AS monto FROM cuenta_pagos
              WHERE cuenta_id = c.id GROUP BY metodo ORDER BY metodo) p) AS pagos,
            ARRAY(SELECT f.id FROM comprobantes_pago f WHERE f.abono_id = m.id ORDER BY f.id) AS fotos
     FROM cliente_movimientos m LEFT JOIN usuarios u ON u.id = m.usuario_id
     LEFT JOIN turnos_caja t ON t.id = m.turno_caja_id
     LEFT JOIN cuentas_mesa c ON c.id = m.cuenta_id LEFT JOIN mesas me ON me.id = c.mesa_id
     WHERE m.cliente_id = $1 ORDER BY m.creado_en DESC, m.id DESC LIMIT 300`, [c.id]);
  res.set('Cache-Control', 'no-store').json({
    id: c.id, negocio_id: c.negocio_id, nombre: c.nombre, telefono: c.telefono, notas: c.notas,
    saldo: await saldoDe(pool, c.id), movimientos: rows,
  });
}));

const yaRegistrado = async (db, uuid) => {
  if (!uuid) return null;
  const { rows: [m] } = await db.query('SELECT id FROM cliente_movimientos WHERE client_uuid = $1', [uuid]);
  return m || null;
};

// Lo que ya debía antes (del cuaderno), sin una cuenta de la app.
r.post('/clientes/:id/deuda', permiso, h(async (req, res) => {
  const monto = Math.round(Number(req.body.monto));
  if (!(monto > 0) || monto > 1e9) throw new ErrorCliente('Escribe cuánto debe');
  const uuid = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  await transaccion(async db => {
    const c = await buscarCliente(db, req, true);
    const ya = await yaRegistrado(db, uuid);
    if (ya) return res.json(ya);
    const { rows: [m] } = await db.query(
      `INSERT INTO cliente_movimientos (cliente_id, tipo, monto, nota, usuario_id, client_uuid) VALUES ($1, 'fiado', $2, $3, $4, $5) RETURNING id`,
      [c.id, monto, texto(req.body.nota, 200) || 'Deuda de antes', req.usuario.id, uuid]);
    res.status(201).json(m);
  });
}));

// Abono: { monto, metodo: efectivo|transferencia|tarjeta, nota?, directo? }.
// Entra a la caja abierta y cuenta en ese cierre. Yoni también puede recibirlo
// él mismo (directo): va a Finanzas de una y no toca la caja. Con metodo
// 'ajuste' (solo Yoni) baja la deuda sin que entre plata.
r.post('/clientes/:id/abonos', permiso, h(async (req, res) => {
  const monto = Math.round(Number(req.body.monto));
  if (!(monto > 0)) throw new ErrorCliente('Escribe cuánto abonó');
  const { metodo } = req.body;
  const esAdmin = req.usuario.rol === 'admin';
  if (!['efectivo', 'transferencia', 'tarjeta', 'ajuste'].includes(metodo)) throw new ErrorCliente('Elige cómo pagó');
  if (metodo === 'ajuste' && !esAdmin) throw new ErrorCliente('Eso solo lo hace Yoni', 403);
  const directo = esAdmin && req.body.directo === true && metodo !== 'ajuste';
  const uuid = UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null;
  const nota = texto(req.body.nota, 200);
  await transaccion(async db => {
    const c = await buscarCliente(db, req, true);
    const ya = await yaRegistrado(db, uuid);
    if (ya) return res.json({ ...ya, saldo: await saldoDe(db, c.id) }); // reenvío sin señal
    const saldo = await saldoDe(db, c.id);
    if (monto > saldo + 0.5) throw new ErrorCliente(saldo > 0.5 ? `${c.nombre} solo debe ${plata(saldo)}` : `${c.nombre} no debe nada`);

    let turnoId = null, movimientoId = null, destino = null;
    if (metodo !== 'ajuste') {
      const tipos = { efectivo: ['efectivo'], tarjeta: ['datafono', 'efectivo'], transferencia: ['banco', 'nequi'] }[metodo];
      const { rows } = await db.query(
        `SELECT id, tipo FROM cuentas_dinero WHERE activo AND tipo = ANY($1) AND ($2 <> 'transferencia' OR negocio_id = $3) ORDER BY array_position($1, tipo::text), orden, id LIMIT 1`,
        [tipos, metodo, c.negocio_id]);
      if (!rows[0]) throw new ErrorCliente('Falta la cuenta a la que entra esa plata');
      if (metodo === 'transferencia') destino = rows[0].id;
      if (directo) {
        const { rows: [m] } = await db.query(
          `INSERT INTO movimientos (tipo, monto, cuenta_id, negocio_id, categoria_id, descripcion, usuario_id)
           VALUES ('ingreso', $1, $2, $3, (SELECT id FROM categorias_movimiento WHERE nombre = 'Abonos de clientes' AND tipo = 'ingreso'), $4, $5) RETURNING id`,
          [monto, rows[0].id, c.negocio_id, `Abono de ${c.nombre}`, req.usuario.id]);
        movimientoId = m.id;
      } else {
        // FOR SHARE: que no cierren la caja justo mientras entra el abono.
        const { rows: [t] } = await db.query(`SELECT id FROM turnos_caja WHERE negocio_id = $1 AND estado = 'abierto' FOR SHARE`, [c.negocio_id]);
        if (!t) throw new ErrorCliente(esAdmin ? 'La caja está cerrada. Marca que la plata la recibiste tú.' : 'Primero abre la caja: el abono entra ahí');
        turnoId = t.id;
      }
    }
    const { rows: [m] } = await db.query(
      `INSERT INTO cliente_movimientos (cliente_id, tipo, monto, metodo, cuenta_dinero_id, turno_caja_id, movimiento_id, nota, usuario_id, client_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [c.id, metodo === 'ajuste' ? 'ajuste' : 'abono', monto, metodo === 'ajuste' ? null : metodo, destino, turnoId, movimientoId, nota, req.usuario.id, uuid]);
    res.status(201).json({ id: m.id, saldo: saldo - monto });
  });
}));

// Anular uno mal anotado. El fiado de una cuenta no se anula aquí (la venta ya
// se cobró así); un abono solo mientras su caja siga abierta, porque después
// ya entró en ese cierre.
r.post('/clientes/:id/movimientos/:mid/anular', permiso, h(async (req, res) => {
  await transaccion(async db => {
    const c = await buscarCliente(db, req, true);
    const { rows: [m] } = await db.query('SELECT * FROM cliente_movimientos WHERE id = $1 AND cliente_id = $2', [Number(req.params.mid) || 0, c.id]);
    if (!m) throw new ErrorCliente('No existe', 404);
    if (m.anulado) return res.json({ ok: true });
    if (m.cuenta_id) throw new ErrorCliente('Ese fiado es de una cuenta ya cobrada. Yoni puede bajarle la deuda con un ajuste.');
    if ((m.tipo === 'ajuste' || m.movimiento_id) && req.usuario.rol !== 'admin') throw new ErrorCliente('Eso solo lo hace Yoni', 403);
    if (m.tipo === 'fiado' && await saldoDe(db, c.id) < Number(m.monto) - 0.5) throw new ErrorCliente('Ya abonó a esa deuda: anula primero el abono');
    if (m.turno_caja_id) {
      const { rows: [t] } = await db.query(`SELECT estado FROM turnos_caja WHERE id = $1 FOR SHARE`, [m.turno_caja_id]);
      if (t.estado !== 'abierto') throw new ErrorCliente('La caja de ese abono ya se cerró: ya no se puede anular');
    }
    if (m.movimiento_id) await db.query('UPDATE movimientos SET anulado = true WHERE id = $1', [m.movimiento_id]);
    await db.query('UPDATE cliente_movimientos SET anulado = true, anulado_por = $2 WHERE id = $1', [m.id, req.usuario.id]);
    res.json({ ok: true });
  });
}));

// Foto del comprobante de un abono (por id o por el client_uuid del abono).
r.post('/clientes/abonos/:ref/comprobante', permiso, h(async (req, res) => {
  const porUuid = UUID_RE.test(req.params.ref);
  if (!porUuid && !/^\d{1,9}$/.test(req.params.ref)) throw new ErrorCliente('No existe', 404);
  const { rows: [a] } = await pool.query(
    `SELECT m.id, c.negocio_id, (SELECT COUNT(*)::int FROM comprobantes_pago f WHERE f.abono_id = m.id) AS n
     FROM cliente_movimientos m JOIN clientes c ON c.id = m.cliente_id WHERE m.${porUuid ? 'client_uuid' : 'id'} = $1 AND m.tipo = 'abono'`, [req.params.ref]);
  if (!a || !puedeVerNegocio(req.usuario, a.negocio_id)) throw new ErrorCliente('Ese abono no existe', 404);
  const f = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(req.body.imagen || '');
  if (!f) throw new ErrorCliente('La foto debe ser JPG, PNG o WebP');
  const imagen = Buffer.from(f[2], 'base64');
  if (imagen.length > 700 * 1024) throw new ErrorCliente('La foto es muy pesada', 413);
  if (a.n >= 10) throw new ErrorCliente('Este abono ya tiene 10 comprobantes');
  await pool.query(
    `INSERT INTO comprobantes_pago (abono_id, client_uuid, imagen, tipo, usuario_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (client_uuid) DO NOTHING`,
    [a.id, UUID_RE.test(req.body.client_uuid || '') ? req.body.client_uuid : null, imagen, f[1], req.usuario.id]);
  res.status(201).json({ ok: true });
}));

module.exports = r;
