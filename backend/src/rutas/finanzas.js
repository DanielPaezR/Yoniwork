// Finanzas: ingresos, egresos y traslados entre Efectivo, Nequi y
// Bancolombia, con negocio y categoría. Los saldos se calculan siempre a
// partir de los movimientos (nunca se guardan), así no se descuadran.
const express = require('express');
const { pool } = require('../db');
const { autenticar, requiereRol } = require('../middleware/auth');
const { ZONA, hoyColombia, inicioMesColombia } = require('../helpers/fechas');

const r = express.Router();
r.use(autenticar, requiereRol('admin'));

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const DIA_LOCAL = `(m.fecha AT TIME ZONE '${ZONA}')::date`;

function rango(q) {
  const desde = FECHA_RE.test(q.desde || '') ? q.desde : inicioMesColombia();
  const hasta = FECHA_RE.test(q.hasta || '') ? q.hasta : hoyColombia();
  return { desde, hasta };
}

// Mismo largo, justo antes: para comparar "este mes" contra "el anterior".
function rangoAnterior({ desde, hasta }) {
  const d = new Date(desde + 'T00:00:00Z');
  const h = new Date(hasta + 'T00:00:00Z');
  const dias = Math.round((h - d) / 86400000) + 1;
  const hastaAnt = new Date(d.getTime() - 86400000);
  const desdeAnt = new Date(hastaAnt.getTime() - (dias - 1) * 86400000);
  return { desde: desdeAnt.toISOString().slice(0, 10), hasta: hastaAnt.toISOString().slice(0, 10) };
}

// Filtro opcional por negocio: id numérico, 'general' (sin negocio) o vacío (todos).
function filtroNegocio(valor, params) {
  if (valor === 'general') return ' AND m.negocio_id IS NULL';
  if (/^\d+$/.test(String(valor || ''))) {
    params.push(Number(valor));
    return ` AND m.negocio_id = $${params.length}`;
  }
  return '';
}

async function totalesPeriodo(rg, negocio) {
  const params = [rg.desde, rg.hasta];
  const fn = filtroNegocio(negocio, params);
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(monto) FILTER (WHERE tipo = 'ingreso'), 0)::float AS ingresos,
            COALESCE(SUM(monto) FILTER (WHERE tipo = 'egreso'), 0)::float AS egresos,
            COUNT(*)::int AS cantidad
     FROM movimientos m
     WHERE NOT anulado AND ${DIA_LOCAL} BETWEEN $1 AND $2 ${fn}`,
    params
  );
  return { ...rows[0], neto: rows[0].ingresos - rows[0].egresos };
}

r.get('/resumen', async (req, res) => {
  const rg = rango(req.query);
  const negocio = req.query.negocio_id;

  // Saldo actual de cada cuenta (histórico completo, sin filtro de negocio:
  // el dinero de la cuenta es uno solo).
  const saldos = pool.query(
    `SELECT c.id, c.nombre, c.tipo, c.color,
            (c.saldo_inicial
              + COALESCE(SUM(m.monto) FILTER (WHERE m.tipo = 'ingreso' AND m.cuenta_id = c.id), 0)
              - COALESCE(SUM(m.monto) FILTER (WHERE m.tipo IN ('egreso', 'traslado') AND m.cuenta_id = c.id), 0)
              + COALESCE(SUM(m.monto) FILTER (WHERE m.tipo = 'traslado' AND m.cuenta_destino_id = c.id), 0)
            )::float AS saldo
     FROM cuentas_dinero c
     LEFT JOIN movimientos m ON NOT m.anulado AND (m.cuenta_id = c.id OR m.cuenta_destino_id = c.id)
     WHERE c.activo
     GROUP BY c.id ORDER BY c.orden, c.id`
  );

  const pNeg = [rg.desde, rg.hasta];
  const porNegocio = pool.query(
    `SELECT m.negocio_id, COALESCE(n.nombre, 'General') AS nombre, COALESCE(n.color, '#888888') AS color,
            COALESCE(SUM(m.monto) FILTER (WHERE m.tipo = 'ingreso'), 0)::float AS ingresos,
            COALESCE(SUM(m.monto) FILTER (WHERE m.tipo = 'egreso'), 0)::float AS egresos
     FROM movimientos m LEFT JOIN negocios n ON n.id = m.negocio_id
     WHERE NOT m.anulado AND m.tipo <> 'traslado' AND ${DIA_LOCAL} BETWEEN $1 AND $2
     GROUP BY m.negocio_id, n.nombre, n.color ORDER BY SUM(m.monto) DESC`,
    pNeg
  );

  const pCat = [rg.desde, rg.hasta];
  const fnCat = filtroNegocio(negocio, pCat);
  const porCategoria = pool.query(
    `SELECT m.tipo, m.categoria_id, COALESCE(c.nombre, 'Sin categoría') AS nombre,
            SUM(m.monto)::float AS total, COUNT(*)::int AS cantidad
     FROM movimientos m LEFT JOIN categorias_movimiento c ON c.id = m.categoria_id
     WHERE NOT m.anulado AND m.tipo <> 'traslado' AND ${DIA_LOCAL} BETWEEN $1 AND $2 ${fnCat}
     GROUP BY m.tipo, m.categoria_id, c.nombre ORDER BY total DESC`,
    pCat
  );

  // Por cuenta en el periodo: de dónde entra y por dónde sale la plata.
  const pCta = [rg.desde, rg.hasta];
  const fnCta = filtroNegocio(negocio, pCta);
  const porCuenta = pool.query(
    `SELECT m.cuenta_id,
            COALESCE(SUM(m.monto) FILTER (WHERE m.tipo = 'ingreso'), 0)::float AS ingresos,
            COALESCE(SUM(m.monto) FILTER (WHERE m.tipo = 'egreso'), 0)::float AS egresos
     FROM movimientos m
     WHERE NOT m.anulado AND m.tipo <> 'traslado' AND ${DIA_LOCAL} BETWEEN $1 AND $2 ${fnCta}
     GROUP BY m.cuenta_id`,
    pCta
  );

  const pDia = [rg.desde, rg.hasta];
  const fnDia = filtroNegocio(negocio, pDia);
  const porDia = pool.query(
    `SELECT to_char(${DIA_LOCAL}, 'YYYY-MM-DD') AS dia,
            COALESCE(SUM(m.monto) FILTER (WHERE m.tipo = 'ingreso'), 0)::float AS ingresos,
            COALESCE(SUM(m.monto) FILTER (WHERE m.tipo = 'egreso'), 0)::float AS egresos
     FROM movimientos m
     WHERE NOT m.anulado AND m.tipo <> 'traslado' AND ${DIA_LOCAL} BETWEEN $1 AND $2 ${fnDia}
     GROUP BY 1 ORDER BY 1`,
    pDia
  );

  const [s, pn, pc, pcu, pd, actual, anterior] = await Promise.all([
    saldos, porNegocio, porCategoria, porCuenta, porDia,
    totalesPeriodo(rg, negocio), totalesPeriodo(rangoAnterior(rg), negocio),
  ]);

  // Datos de interés para mostrar en pantalla
  const egresosCat = pc.rows.filter(c => c.tipo === 'egreso');
  const dias = pd.rows.length || 1;
  const datos = {
    gasto_mayor_categoria: egresosCat[0] || null,
    promedio_ingreso_dia: Math.round(actual.ingresos / dias),
    variacion_egresos: anterior.egresos > 0 ? Math.round(((actual.egresos - anterior.egresos) / anterior.egresos) * 100) : null,
    variacion_ingresos: anterior.ingresos > 0 ? Math.round(((actual.ingresos - anterior.ingresos) / anterior.ingresos) * 100) : null,
    margen: actual.ingresos > 0 ? Math.round((actual.neto / actual.ingresos) * 100) : null,
  };

  res.json({
    rango: rg,
    saldos: s.rows,
    total_disponible: s.rows.reduce((a, c) => a + c.saldo, 0),
    periodo: actual,
    periodo_anterior: anterior,
    por_negocio: pn.rows,
    por_categoria: pc.rows,
    por_cuenta: pcu.rows,
    por_dia: pd.rows,
    datos,
  });
});

r.get('/movimientos', async (req, res) => {
  const rg = rango(req.query);
  const params = [rg.desde, rg.hasta];
  let filtros = filtroNegocio(req.query.negocio_id, params);
  if (/^\d+$/.test(req.query.cuenta_id || '')) {
    params.push(Number(req.query.cuenta_id));
    filtros += ` AND (m.cuenta_id = $${params.length} OR m.cuenta_destino_id = $${params.length})`;
  }
  if (['ingreso', 'egreso', 'traslado'].includes(req.query.tipo)) {
    params.push(req.query.tipo);
    filtros += ` AND m.tipo = $${params.length}`;
  }
  const limite = Math.min(Number(req.query.limite) || 200, 1000);
  const { rows } = await pool.query(
    `SELECT m.id, m.tipo, m.monto::float AS monto, m.fecha, m.descripcion, m.anulado,
            m.cuenta_id, m.cuenta_destino_id, m.negocio_id, m.categoria_id, m.client_uuid,
            m.turno_caja_id, m.pedido_proveedor_id, m.pago_empleado_id,
            u.nombre AS usuario
     FROM movimientos m LEFT JOIN usuarios u ON u.id = m.usuario_id
     WHERE ${DIA_LOCAL} BETWEEN $1 AND $2 ${filtros}
     ORDER BY m.fecha DESC, m.id DESC LIMIT ${limite}`,
    params
  );
  res.json(rows);
});

r.post('/movimientos', async (req, res) => {
  const b = req.body || {};
  const monto = Number(b.monto);
  if (!['ingreso', 'egreso', 'traslado'].includes(b.tipo)) return res.status(400).json({ error: 'Tipo inválido' });
  if (!(monto > 0)) return res.status(400).json({ error: 'El monto debe ser mayor a cero' });
  if (!b.cuenta_id) return res.status(400).json({ error: 'Elige la cuenta' });
  if (b.tipo === 'traslado' && (!b.cuenta_destino_id || Number(b.cuenta_destino_id) === Number(b.cuenta_id))) {
    return res.status(400).json({ error: 'Elige una cuenta de destino distinta' });
  }
  const fecha = b.fecha ? new Date(b.fecha) : new Date();
  if (isNaN(fecha)) return res.status(400).json({ error: 'Fecha inválida' });

  // client_uuid: si el celular reenvía el mismo movimiento (cola sin
  // conexión), se devuelve el que ya existe en vez de duplicarlo.
  const { rows } = await pool.query(
    `INSERT INTO movimientos (tipo, monto, fecha, cuenta_id, cuenta_destino_id, negocio_id, categoria_id, descripcion, usuario_id, client_uuid)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (client_uuid) DO NOTHING
     RETURNING id, tipo, monto::float AS monto, fecha, descripcion, anulado, cuenta_id, cuenta_destino_id, negocio_id, categoria_id, client_uuid`,
    [b.tipo, monto, fecha, b.cuenta_id, b.tipo === 'traslado' ? b.cuenta_destino_id : null,
     b.negocio_id || null, b.tipo === 'traslado' ? null : b.categoria_id || null,
     (b.descripcion || '').slice(0, 200) || null, req.usuario.id, b.client_uuid || null]
  );
  if (rows[0]) return res.status(201).json(rows[0]);
  const existente = await pool.query(
    'SELECT id, tipo, monto::float AS monto, fecha, descripcion, anulado, cuenta_id, cuenta_destino_id, negocio_id, categoria_id, client_uuid FROM movimientos WHERE client_uuid = $1',
    [b.client_uuid]
  );
  res.status(200).json(existente.rows[0]);
});

// No se borra: se anula, para que quede rastro.
r.patch('/movimientos/:id/anular', async (req, res) => {
  const { rows } = await pool.query(
    `UPDATE movimientos SET anulado = NOT anulado WHERE id = $1 RETURNING id, anulado`, [req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'No existe' });
  res.json(rows[0]);
});

module.exports = r;
