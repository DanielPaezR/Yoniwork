// Barra y cocina: pedidos que llegan por QR (por confirmar), lo que hay que
// preparar (barra o cocina, según la categoría del plato) y los llamados de
// las mesas. Lo usan el encargado y Yoni.
const express = require('express');
const { pool, transaccion } = require('../db');
const { autenticar, puedeVerNegocio } = require('../middleware/auth');
const { nuevaComanda } = require('../helpers/platos');

const { cuadrarExtras, bebidasPorNombre } = require('../helpers/bebidaExtra');

const r = express.Router();
r.use(autenticar);

function negocioDe(req) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  if (!id || !puedeVerNegocio(req.usuario, id)) return null;
  return id;
}

async function itemDeNegocio(db, id, req) {
  if (!/^\d+$/.test(String(id))) return null;
  const { rows: [i] } = await db.query(
    `SELECT i.*, c.negocio_id, c.estado AS estado_cuenta FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id WHERE i.id = $1`, [id]);
  if (!i || !puedeVerNegocio(req.usuario, i.negocio_id)) return null;
  return i;
}

// Cantidades para la insignia de la barra de navegación (se consulta seguido).
r.get('/barra/resumen', async (req, res) => {
  const negocioId = negocioDe(req);
  if (!negocioId) return res.status(400).json({ error: 'Elige el negocio' });
  const { rows: [x] } = await pool.query(
    `SELECT
       (SELECT COUNT(DISTINCT i.cuenta_id) FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id
        WHERE c.negocio_id = $1 AND c.estado = 'abierta' AND i.estado = 'por_confirmar')::int AS nuevos,
       (SELECT COUNT(*) FROM llamados WHERE negocio_id = $1 AND atendido_en IS NULL)::int AS llamados`, [negocioId]);
  res.set('Cache-Control', 'no-store').json(x);
});

r.get('/barra', async (req, res) => {
  const negocioId = negocioDe(req);
  if (!negocioId) return res.status(400).json({ error: 'Elige el negocio' });
  const { rows: items } = await pool.query(
    `SELECT i.id, i.cuenta_id, i.nombre, i.precio::float AS precio, i.cantidad, i.notas, i.estado, i.origen, i.creado_en, i.listo_en,
            i.opciones, i.puesto, kr.numero AS comanda, kr.id AS pedido_id, kr.creado_en AS pedido_en, k.adicional_de IS NOT NULL AS adicional,
            COALESCE(mc.destino, 'barra') AS destino, m.nombre AS mesa, z.nombre AS zona, c.nombre AS cuenta_nombre, c.client_uuid AS cuenta_uuid, c.tipo AS cuenta_tipo, c.telefono, c.direccion, c.barrio, c.referencia, c.entrega, c.pago_previsto, c.paga_con::float AS paga_con, c.para_cuando, c.notas_domicilio
     FROM cuenta_items i
     JOIN cuentas_mesa c ON c.id = i.cuenta_id
     JOIN turnos_caja t ON t.id = c.turno_caja_id AND t.estado = 'abierto'
     LEFT JOIN comandas k ON k.id = i.comanda_id
     LEFT JOIN comandas kr ON kr.id = COALESCE(k.adicional_de, k.id)
     LEFT JOIN menu_items mi ON mi.id = i.menu_item_id
     LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
     LEFT JOIN mesas m ON m.id = c.mesa_id
     LEFT JOIN zonas z ON z.id = m.zona_id
     WHERE c.negocio_id = $1 AND c.estado <> 'anulada' AND i.menu_item_id IS NOT NULL
       AND (i.estado = 'por_confirmar' AND c.estado = 'abierta' OR i.estado IN ('pendiente', 'listo'))
     ORDER BY COALESCE(kr.orden, extract(epoch FROM COALESCE(kr.creado_en, i.creado_en))), kr.id, k.adicional_de IS NOT NULL, i.id`, [negocioId]);
  const { rows: llamados } = await pool.query(
    `SELECT l.id, l.motivo, l.creado_en, m.nombre AS mesa, z.nombre AS zona
     FROM llamados l JOIN mesas m ON m.id = l.mesa_id LEFT JOIN zonas z ON z.id = m.zona_id
     WHERE l.negocio_id = $1 AND l.atendido_en IS NULL ORDER BY l.creado_en`, [negocioId]);
  // Bebidas que van con los platos y todavía no se han llevado, por mesa.
  const { rows: mesas } = await pool.query(
    `SELECT c.id, c.bebidas_llevadas AS llevadas, m.nombre AS mesa, c.nombre AS cuenta_nombre, c.tipo AS cuenta_tipo,
            json_agg(json_build_object('opciones', i.opciones) ORDER BY i.id) AS items, MIN(i.creado_en) AS desde
     FROM cuentas_mesa c
     JOIN turnos_caja t ON t.id = c.turno_caja_id AND t.estado = 'abierto'
     JOIN cuenta_items i ON i.cuenta_id = c.id AND i.opciones->>'bebida' IS NOT NULL AND i.estado IN ('pendiente', 'listo', 'entregado')
     LEFT JOIN mesas m ON m.id = c.mesa_id
     WHERE c.negocio_id = $1 AND c.estado = 'abierta' AND c.enviado_en IS NULL
     GROUP BY c.id, m.nombre ORDER BY desde`, [negocioId]);
  const bebidas = mesas.map(({ items: van, llevadas, ...c }) => ({
    ...c, bebidas: Object.entries(bebidasPorNombre(van)).map(([nombre, total]) => ({ nombre, total, faltan: Math.max(0, total - (llevadas[nombre] || 0)) })).filter(b => b.faltan),
  })).filter(c => c.bebidas.length);
  res.set('Cache-Control', 'no-store').json({ items, llamados, bebidas });
});

// Confirmar o rechazar lo que pidió una mesa por QR.
// { cuenta_id, aceptar: [ids], rechazar: [ids] }
r.post('/barra/confirmar', async (req, res) => {
  const aceptar = (req.body.aceptar || []).map(Number).filter(Boolean);
  const rechazar = (req.body.rechazar || []).map(Number).filter(Boolean);
  await transaccion(async db => {
    const { rows } = await db.query(
      `SELECT i.id, i.cuenta_id, c.negocio_id, c.turno_caja_id FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id
       WHERE i.id = ANY($1::int[]) AND i.estado = 'por_confirmar' FOR UPDATE OF i`, [[...aceptar, ...rechazar]]);
    if (rows.some(x => !puedeVerNegocio(req.usuario, x.negocio_id))) return res.status(403).json({ error: 'Sin acceso' });
    const ids = new Set(rows.map(x => x.id));
    const si = aceptar.filter(id => ids.has(id)), no = rechazar.filter(id => ids.has(id));
    // Lo aceptado entra a la cocina como una comanda por mesa.
    for (const cuentaId of new Set(rows.filter(x => si.includes(x.id)).map(x => x.cuenta_id))) {
      const fila = rows.find(x => x.cuenta_id === cuentaId);
      const ids = rows.filter(x => x.cuenta_id === cuentaId && si.includes(x.id)).map(x => x.id);
      const comanda = await nuevaComanda(db, { cuentaId, turnoId: fila.turno_caja_id, usuarioId: req.usuario.id, origen: 'qr' });
      await db.query(`UPDATE cuenta_items SET estado = 'pendiente', comanda_id = $2 WHERE id = ANY($1::int[])`, [ids, comanda.id]);
      await cuadrarExtras(db, cuentaId);
    }
    if (no.length) await db.query(`UPDATE cuenta_items SET estado = 'anulado' WHERE id = ANY($1::int[])`, [no]);
    res.json({ aceptados: si.length, rechazados: no.length });
  });
});

// Avanzar un plato: pendiente → listo → entregado.
r.patch('/barra/items/:id', async (req, res) => {
  const estado = ['pendiente', 'listo', 'entregado'].includes(req.body.estado) ? req.body.estado : null;
  if (!estado) return res.status(400).json({ error: 'Estado inválido' });
  const item = await itemDeNegocio(pool, req.params.id, req);
  if (!item) return res.status(404).json({ error: 'No existe' });
  if (!['pendiente', 'listo', 'entregado'].includes(item.estado)) return res.status(400).json({ error: 'Ese plato no está en preparación' });
  await pool.query(
    `UPDATE cuenta_items SET estado = $2::varchar, listo_en = CASE WHEN $2::varchar = 'listo' THEN now() ELSE listo_en END,
       entregado_en = CASE WHEN $2::varchar = 'entregado' THEN now() ELSE NULL END WHERE id = $1`, [item.id, estado]);
  res.json({ ok: true });
});

// Cambiar el orden de la cocina. { negocio_id, pedidos: [ids en el orden nuevo] }
// Los pedidos se reparten entre ellos los lugares que ya tenían: los que
// lleguen después siguen quedando al final.
r.post('/barra/orden', async (req, res) => {
  const negocioId = negocioDe(req);
  if (!negocioId) return res.status(400).json({ error: 'Elige el negocio' });
  const pedidos = [...new Set((Array.isArray(req.body.pedidos) ? req.body.pedidos : []).map(Number).filter(Number.isInteger))].slice(0, 100);
  await transaccion(async db => {
    const { rows } = await db.query(
      `SELECT k.id, COALESCE(k.orden, extract(epoch FROM k.creado_en))::float AS lugar
       FROM comandas k JOIN cuentas_mesa c ON c.id = k.cuenta_id
       WHERE k.id = ANY($1::int[]) AND k.adicional_de IS NULL AND c.negocio_id = $2 ORDER BY k.id FOR UPDATE OF k`, [pedidos, negocioId]);
    const lugares = rows.map(x => x.lugar).sort((a, b) => a - b);
    const ids = pedidos.filter(id => rows.some(x => x.id === id));
    for (const [i, id] of ids.entries()) {
      if (i && lugares[i] <= lugares[i - 1]) lugares[i] = lugares[i - 1] + 0.001;
      await db.query('UPDATE comandas SET orden = $2 WHERE id = $1', [id, lugares[i]]);
    }
    res.json({ ok: true, ordenados: ids.length });
  });
});

r.post('/barra/llamados/:id/atender', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).json({ error: 'No existe' });
  const { rows: [l] } = await pool.query('SELECT negocio_id FROM llamados WHERE id = $1', [req.params.id]);
  if (!l || !puedeVerNegocio(req.usuario, l.negocio_id)) return res.status(404).json({ error: 'No existe' });
  await pool.query('UPDATE llamados SET atendido_en = now(), atendido_por = $2 WHERE id = $1 AND atendido_en IS NULL', [req.params.id, req.usuario.id]);
  res.json({ ok: true });
});

module.exports = r;
