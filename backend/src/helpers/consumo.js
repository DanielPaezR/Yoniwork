// Consumo de insumos a partir de los conteos de inventario.
//
// Adaptado de la sugerencia de pedidos de Manejo_inventarios, que medía el
// ritmo con las ventas de cada producto. Aquí los platos no descuentan
// ingredientes, así que el ritmo sale de los conteos de cada 8 días:
//
//   consumo del periodo = conteo anterior + lo que llegó − conteo actual
//
// Se combina el último periodo (60%) con el promedio de los anteriores
// (40%), igual que el original, para seguir la tendencia sin exagerar una
// semana rara. Todo en unidad base (und, kg, l…); la unidad de compra
// (caja, bulto…) se usa solo al sugerir cuánto pedir.

const DIA = 86400000;
const PERIODOS = 4; // cuántos periodos entre conteos se miran

async function analizarInsumos(db, negocioId) {
  const [insumos, conteos, recibidos, ultimos] = [
    await db.query(
      `SELECT i.id, i.nombre, i.categoria, i.proveedor_id, i.unidad_base, i.unidad_compra,
              i.factor_compra::float AS factor_compra, i.stock_minimo::float AS stock_minimo,
              i.precio_compra::float AS precio_compra
       FROM insumos i WHERE i.negocio_id = $1 AND i.activo ORDER BY i.categoria NULLS LAST, i.nombre`, [negocioId]),
    await db.query(
      `SELECT cd.insumo_id, cd.cantidad::float AS cantidad, c.fecha
       FROM conteo_detalle cd JOIN conteos_inventario c ON c.id = cd.conteo_id
       WHERE c.negocio_id = $1 AND c.fecha > now() - interval '180 days'
       ORDER BY c.fecha`, [negocioId]),
    await db.query(
      `SELECT pd.insumo_id, (COALESCE(pd.cantidad_recibida, pd.cantidad_compra) * i.factor_compra)::float AS cantidad, pe.fecha_recibido AS fecha
       FROM pedido_detalle pd
       JOIN pedidos_proveedor pe ON pe.id = pd.pedido_id
       JOIN insumos i ON i.id = pd.insumo_id
       WHERE pe.negocio_id = $1 AND pe.estado = 'recibido' AND pe.fecha_recibido > now() - interval '180 days'`, [negocioId]),
    await db.query(
      `SELECT DISTINCT ON (pd.insumo_id) pd.insumo_id, pd.cantidad_compra::float AS cantidad_compra,
              pd.precio_unitario::float AS precio_unitario, pe.fecha_pedido AS fecha, pe.estado
       FROM pedido_detalle pd JOIN pedidos_proveedor pe ON pe.id = pd.pedido_id
       WHERE pe.negocio_id = $1 AND pe.estado IN ('pedido', 'recibido')
       ORDER BY pd.insumo_id, pe.fecha_pedido DESC`, [negocioId]),
  ];

  const agrupar = filas => filas.reduce((m, f) => {
    if (!m.has(f.insumo_id)) m.set(f.insumo_id, []);
    m.get(f.insumo_id).push({ ...f, t: new Date(f.fecha).getTime() });
    return m;
  }, new Map());
  const conteosPor = agrupar(conteos.rows);
  const recibidosPor = agrupar(recibidos.rows);
  const ultimoPor = new Map(ultimos.rows.map(u => [u.insumo_id, u]));
  const ahora = Date.now();

  return insumos.rows.map(ins => {
    const cs = conteosPor.get(ins.id) || [];
    const rs = recibidosPor.get(ins.id) || [];
    const llego = (desde, hasta) => rs.filter(r => r.t > desde && r.t <= hasta).reduce((a, r) => a + r.cantidad, 0);

    // Ritmo por periodo entre conteos consecutivos
    const ritmos = [];
    for (let k = 1; k < cs.length; k++) {
      const dias = (cs[k].t - cs[k - 1].t) / DIA;
      if (dias < 0.5) continue; // dos conteos el mismo día no dicen nada
      const consumo = cs[k - 1].cantidad + llego(cs[k - 1].t, cs[k].t) - cs[k].cantidad;
      if (consumo >= 0) ritmos.push(consumo / dias);
    }
    const recientes = ritmos.slice(-PERIODOS);
    let consumoDia = null;
    if (recientes.length === 1) consumoDia = recientes[0];
    if (recientes.length > 1) {
      const anteriores = recientes.slice(0, -1);
      consumoDia = 0.6 * recientes.at(-1) + 0.4 * (anteriores.reduce((a, b) => a + b, 0) / anteriores.length);
    }
    const tendencia = recientes.length > 1 && consumoDia > 0
      ? Math.round(((recientes.at(-1) - consumoDia) / consumoDia) * 100) : null;

    const ultimoConteo = cs.at(-1) || null;
    let stockEstimado = null;
    let diasDesdeConteo = null;
    let recibidoDesde = 0;
    if (ultimoConteo) {
      diasDesdeConteo = (ahora - ultimoConteo.t) / DIA;
      recibidoDesde = llego(ultimoConteo.t, ahora);
      stockEstimado = Math.max(0, ultimoConteo.cantidad + recibidoDesde - (consumoDia || 0) * diasDesdeConteo);
    }

    return {
      ...ins,
      stock_contado: ultimoConteo ? ultimoConteo.cantidad : null,
      fecha_conteo: ultimoConteo ? ultimoConteo.fecha : null,
      dias_desde_conteo: diasDesdeConteo === null ? null : Math.floor(diasDesdeConteo),
      recibido_desde_conteo: recibidoDesde,
      stock_estimado: stockEstimado === null ? null : redondear(stockEstimado),
      consumo_dia: consumoDia === null ? null : redondear(consumoDia),
      consumo_semana: consumoDia === null ? null : redondear(consumoDia * 7),
      tendencia,
      dias_restantes: consumoDia > 0 && stockEstimado !== null ? Math.floor(stockEstimado / consumoDia) : null,
      bajo_minimo: stockEstimado !== null && ins.stock_minimo > 0 && stockEstimado < ins.stock_minimo,
      ultimo_pedido: ultimoPor.get(ins.id) || null,
    };
  });
}

// Cuánto pedir de cada insumo para que alcance hasta el próximo pedido.
function sugerir(insumo, proveedor) {
  const ciclo = proveedor.modo_pedido === 'ciclo' ? proveedor.cada_dias : 8;
  const cobertura = ciclo + (proveedor.dias_entrega || 0);
  const f = insumo.factor_compra || 1;
  const stock = insumo.stock_estimado;
  let base = 0;
  let razon;

  if (insumo.consumo_dia !== null && stock !== null) {
    base = insumo.consumo_dia * cobertura + insumo.stock_minimo - stock;
    razon = 'consumo';
  } else if (stock !== null && insumo.stock_minimo > 0 && stock < insumo.stock_minimo) {
    base = insumo.stock_minimo * 2 - stock;
    razon = 'bajo_minimo';
  } else if (insumo.ultimo_pedido) {
    return { cantidad: insumo.ultimo_pedido.cantidad_compra, razon: 'como_ultimo', cobertura };
  } else {
    return { cantidad: 0, razon: 'sin_datos', cobertura };
  }
  return { cantidad: Math.max(0, Math.ceil(base / f - 0.05)), razon, cobertura };
}

const redondear = n => Math.round(n * 100) / 100;

module.exports = { analizarInsumos, sugerir };
