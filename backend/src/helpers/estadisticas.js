// Estadísticas para Yoni: ventas, platos, ganancia y control por negocio, con
// frases en lenguaje normal. Lo usan la pantalla y el resumen de los lunes.
//
// - Un día va de 6 a. m. a 6 a. m. (la discoteca cierra de madrugada): lo que
//   pasó en una caja cuenta para el día en que se abrió.
// - Ventas = lo cobrado en las cuentas, más lo fiado (cuenta el día en que se
//   vendió; el abono no se vuelve a sumar).
// - Ganancia = lo que vendió y entró menos lo que gastó ese negocio. Los
//   retiros y aportes de socios y los gastos sin negocio van aparte, en el
//   balance general. Las propinas son del equipo: no cuentan.
const { masDias, diaSemana, lunesDe, finDeMes, diasEntre } = require('./fechas');

const diaTurno = t => `((${t}.abierto_en AT TIME ZONE 'America/Bogota') - interval '6 hours')::date`;
const VIVO = `i.estado NOT IN ('anulado', 'por_confirmar')`;
// Compras ya pagadas que no quedaron como gasto en Finanzas (alias c).
const SIN_ANOTAR = `c.activo AND c.pagado AND NOT c.ya_anotado
  AND NOT EXISTS (SELECT 1 FROM movimientos mv WHERE mv.id = c.movimiento_id AND NOT mv.anulado)`;

const PERIODOS = ['semana', 'mes', 'trimestre', 'ano'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

// ---------- fechas del periodo ----------
const primero = f => f.slice(0, 8) + '01';
// Mismo día n meses después; si ese mes es más corto, su último día.
function masMeses(f, n) {
  const [a, m, d] = f.split('-').map(Number);
  const t = a * 12 + (m - 1) + n;
  const inicio = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`;
  return inicio.slice(0, 8) + String(Math.min(d, Number(finDeMes(inicio).slice(8)))).padStart(2, '0');
}
const nombreMes = f => MESES[Number(f.slice(5, 7)) - 1];
const corta = f => `${Number(f.slice(8))} ${nombreMes(f).slice(0, 3)}`;

// Lo que cubre el periodo que contiene a "ref" y contra qué se compara: el
// anterior hasta la misma altura (del 1 al 15 contra del 1 al 15). "corte" es
// el último día que se compara: ayer, mientras el de hoy no haya terminado.
function rangoPeriodo(periodo, ref, hoy, corte = hoy) {
  let desde, fin, desdeAnt, hastaAnt, titulo, anterior;
  if (ref > hoy) ref = hoy;
  const saltar = { mes: 1, trimestre: 3, ano: 12 }[periodo];
  if (periodo === 'semana') {
    desde = lunesDe(ref); fin = masDias(desde, 6);
  } else if (periodo === 'mes') {
    desde = primero(ref); fin = finDeMes(ref);
  } else if (periodo === 'trimestre') {
    desde = masMeses(primero(ref), -2); fin = finDeMes(ref);
  } else {
    desde = ref.slice(0, 4) + '-01-01'; fin = ref.slice(0, 4) + '-12-31';
  }
  const enCurso = fin >= hoy;
  const hasta = enCurso ? hoy : fin;
  const comparado = hasta < corte ? hasta : corte;
  if (periodo === 'semana') {
    desdeAnt = masDias(desde, -7); hastaAnt = masDias(comparado, -7);
    titulo = enCurso ? 'esta semana' : `la semana del ${corta(desde)}`;
    anterior = enCurso ? 'la semana pasada' : 'la semana anterior';
  } else {
    desdeAnt = masMeses(desde, -saltar);
    hastaAnt = comparado === fin ? finDeMes(masMeses(desde, -1)) : masMeses(comparado, -saltar);
    if (periodo === 'mes') { titulo = nombreMes(desde); anterior = nombreMes(desdeAnt); }
    else if (periodo === 'trimestre') { titulo = `${nombreMes(desde)} a ${nombreMes(fin)}`; anterior = 'los tres meses de antes'; }
    else { titulo = desde.slice(0, 4); anterior = desdeAnt.slice(0, 4); }
  }
  return { periodo, desde, hasta, fin, comparado, en_curso: enCurso, anterior: { desde: desdeAnt, hasta: hastaAnt, titulo: anterior }, titulo,
    previo: masDias(desde, -1), siguiente: enCurso ? null : masDias(fin, 1) };
}

// ---------- consultas ----------
async function leer(pool, ids, rg, desdeSerie) {
  const q = (sql, params) => pool.query(sql, params).then(r => r.rows);
  const D = diaTurno('t');
  const { desde, hasta, anterior: ant } = rg;
  const cobradas = `cuentas_mesa c JOIN turnos_caja t ON t.id = c.turno_caja_id`;
  const [ventas, movs, inicios, pedidos, horas, metodos, platos, menu, elegidos, cajas, anuladas, descuentos, fiado, porPagar, compras] = await Promise.all([
    q(`SELECT c.negocio_id, ${D} AS dia, SUM(p.monto)::float AS total, COUNT(DISTINCT c.id)::int AS cuentas
       FROM cuenta_pagos p JOIN cuentas_mesa c ON c.id = p.cuenta_id JOIN turnos_caja t ON t.id = c.turno_caja_id
       WHERE c.estado = 'pagada' AND c.negocio_id = ANY($1) AND ${D} BETWEEN $2 AND $3 GROUP BY 1, 2`, [ids, desdeSerie, hasta]),
    // Finanzas, más los gastos de cajas que todavía no han cerrado.
    q(`SELECT x.negocio_id, x.dia, x.tipo, x.categoria, x.de_caja, SUM(x.monto)::float AS total FROM (
         SELECT m.negocio_id, CASE WHEN t.id IS NULL THEN (m.fecha AT TIME ZONE 'America/Bogota')::date ELSE ${D} END AS dia,
                m.tipo, k.nombre AS categoria, t.id IS NOT NULL AS de_caja, m.monto
         FROM movimientos m LEFT JOIN turnos_caja t ON t.id = m.turno_caja_id LEFT JOIN categorias_movimiento k ON k.id = m.categoria_id
         WHERE NOT m.anulado AND m.tipo <> 'traslado'
         UNION ALL
         SELECT t.negocio_id, ${D}, 'egreso', COALESCE(k.nombre, 'Gastos de caja'), true, g.monto
         FROM gastos_caja g JOIN turnos_caja t ON t.id = g.turno_caja_id LEFT JOIN categorias_movimiento k ON k.id = g.categoria_id
         WHERE NOT g.anulado AND t.estado <> 'recibido' AND NOT t.descartado
       ) x WHERE x.dia BETWEEN $1 AND $2 GROUP BY 1, 2, 3, 4, 5`, [desdeSerie, hasta]),
    q(`SELECT c.negocio_id, MIN(${D}) AS dia FROM ${cobradas} WHERE c.estado = 'pagada' AND c.negocio_id = ANY($1) GROUP BY 1`, [ids]),
    q(`SELECT c.negocio_id, CASE WHEN c.tipo = 'domicilio' THEN 'Domicilio' WHEN c.para_llevar THEN 'Para llevar' WHEN c.tipo = 'barra' THEN 'Barra' ELSE 'Mesa' END AS tipo,
              COUNT(DISTINCT c.id)::int AS cuentas, SUM(p.monto)::float AS total
       FROM ${cobradas} JOIN cuenta_pagos p ON p.cuenta_id = c.id
       WHERE c.estado = 'pagada' AND c.negocio_id = ANY($1) AND ${D} BETWEEN $2 AND $3 GROUP BY 1, 2`, [ids, desde, hasta]),
    q(`SELECT c.negocio_id, EXTRACT(HOUR FROM c.abierta_en AT TIME ZONE 'America/Bogota')::int AS hora, COUNT(*)::int AS cuentas
       FROM ${cobradas} WHERE c.estado = 'pagada' AND c.negocio_id = ANY($1) AND ${D} BETWEEN $2 AND $3 GROUP BY 1, 2`, [ids, desde, hasta]),
    q(`SELECT c.negocio_id, p.metodo, SUM(p.monto)::float AS total
       FROM cuenta_pagos p JOIN cuentas_mesa c ON c.id = p.cuenta_id JOIN turnos_caja t ON t.id = c.turno_caja_id
       WHERE c.estado = 'pagada' AND c.negocio_id = ANY($1) AND ${D} BETWEEN $2 AND $3 GROUP BY 1, 2`, [ids, desde, hasta]),
    q(`SELECT c.negocio_id, i.menu_item_id AS id, COALESCE(mi.nombre, MAX(i.nombre)) AS nombre,
              COALESCE(SUM(i.cantidad) FILTER (WHERE ${D} >= $2), 0)::int AS cantidad,
              COALESCE(SUM(i.cantidad * i.precio) FILTER (WHERE ${D} >= $2), 0)::float AS total,
              COALESCE(SUM(i.cantidad) FILTER (WHERE ${D} BETWEEN $2 AND $6), 0)::int AS ahora,
              COALESCE(SUM(i.cantidad) FILTER (WHERE ${D} BETWEEN $4 AND $5), 0)::int AS antes
       FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id JOIN turnos_caja t ON t.id = c.turno_caja_id
       JOIN menu_items mi ON mi.id = i.menu_item_id
       WHERE c.estado = 'pagada' AND c.negocio_id = ANY($1) AND ${VIVO}
         AND (${D} BETWEEN $2 AND $3 OR ${D} BETWEEN $4 AND $5)
       GROUP BY 1, 2, mi.nombre`, [ids, desde, hasta, ant.desde, ant.hasta, rg.comparado]),
    q(`SELECT m.negocio_id, m.id, m.nombre, m.precio::float AS precio FROM menu_items m LEFT JOIN menu_categorias k ON k.id = m.categoria_id
       WHERE m.negocio_id = ANY($1) AND m.activo AND m.disponible AND m.visible_publico AND NOT m.fijo_dia AND NOT COALESCE(k.adiciones, false)`, [ids]),
    // Lo que escogieron en el menú del día.
    q(`SELECT c.negocio_id, e->>'grupo' AS grupo, e->>'nombre' AS nombre, SUM(i.cantidad)::int AS cantidad
       FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id JOIN turnos_caja t ON t.id = c.turno_caja_id,
            jsonb_array_elements(CASE WHEN jsonb_typeof(i.opciones->'elegidas') = 'array' THEN i.opciones->'elegidas' ELSE '[]' END) e
       WHERE c.estado = 'pagada' AND c.negocio_id = ANY($1) AND ${VIVO} AND ${D} BETWEEN $2 AND $3
         AND e->>'grupo' IN ('Sopa del día', 'Seco del día') GROUP BY 1, 2, 3`, [ids, desde, hasta]),
    q(`SELECT t.id, t.negocio_id, ${D} AS dia, (t.efectivo_contado - t.efectivo_esperado)::float AS diferencia
       FROM turnos_caja t WHERE t.negocio_id = ANY($1) AND t.estado <> 'abierto' AND NOT t.descartado
         AND ${D} BETWEEN $2 AND $3 AND ABS(t.efectivo_contado - t.efectivo_esperado) > 0.5 ORDER BY t.abierto_en DESC`, [ids, desde, hasta]),
    // Solo las que tenían algo pedido: abrir una mesa por error no cuenta.
    q(`SELECT * FROM (
         SELECT c.id, c.negocio_id, ${D} AS dia, COALESCE(m.nombre, c.nombre, 'Para llevar') AS donde, c.motivo_anulacion AS motivo,
                (SELECT split_part(u.nombre, ' ', 1) FROM usuarios u WHERE u.id = c.anulada_por) AS por,
                (SELECT COALESCE(SUM(i.precio * i.cantidad), 0) FROM cuenta_items i
                 WHERE i.cuenta_id = c.id AND i.estado <> 'por_confirmar' AND i.anulado_en IS NULL)::float AS total
         FROM ${cobradas} LEFT JOIN mesas m ON m.id = c.mesa_id
         WHERE c.estado = 'anulada' AND c.negocio_id = ANY($1) AND ${D} BETWEEN $2 AND $3) x
       WHERE x.total > 0 ORDER BY x.dia DESC, x.id DESC`, [ids, desde, hasta]),
    q(`SELECT c.negocio_id, SUM(c.descuento)::float AS total, COUNT(*)::int AS cuentas FROM ${cobradas}
       WHERE c.estado = 'pagada' AND c.descuento > 0 AND c.negocio_id = ANY($1) AND ${D} BETWEEN $2 AND $3 GROUP BY 1`, [ids, desde, hasta]),
    q(`SELECT * FROM (
         SELECT c.id, c.negocio_id, c.nombre,
                SUM(CASE WHEN m.tipo = 'fiado' THEN m.monto ELSE -m.monto END)::float AS saldo,
                MAX(m.creado_en) FILTER (WHERE m.tipo = 'abono') AS ultimo_abono,
                COALESCE(MAX(m.creado_en) FILTER (WHERE m.tipo = 'abono'), MIN(m.creado_en)) AS quieto_desde
         FROM clientes c JOIN cliente_movimientos m ON m.cliente_id = c.id AND NOT m.anulado
         WHERE c.negocio_id = ANY($1) AND c.activo GROUP BY c.id) x WHERE x.saldo > 0.5 ORDER BY x.quieto_desde`, [ids]),
    q(`SELECT negocio_id, es_compra, SUM(total)::float AS total FROM (
         SELECT negocio_id, false AS es_compra, total FROM pedidos_proveedor WHERE estado = 'recibido' AND NOT pagado AND negocio_id = ANY($1)
         UNION ALL SELECT negocio_id, true, valor FROM compras_negocio WHERE activo AND NOT pagado AND negocio_id = ANY($1)) x GROUP BY 1, 2`, [ids]),
    q(`SELECT c.negocio_id, SUM(c.valor)::float AS total FROM compras_negocio c
       WHERE c.negocio_id = ANY($1) AND ${SIN_ANOTAR} AND (c.pagado_en AT TIME ZONE 'America/Bogota')::date BETWEEN $2 AND $3 GROUP BY 1`, [ids, desde, hasta]),
  ]);
  return { ventas, movs, inicios, pedidos, horas, metodos, platos, menu, elegidos, cajas, anuladas, descuentos, fiado, porPagar, compras };
}

// En qué cuenta cada movimiento de Finanzas.
function clase(m) {
  if (m.tipo === 'egreso') return m.categoria === 'Retiro de socio' ? 'retiro' : 'gasto';
  if (m.categoria === 'Aporte de socio') return 'aporte';
  if (m.categoria === 'Propinas del equipo' || m.categoria === 'Abonos de clientes') return null;
  // Las ventas de la caja ya se cuentan por las cuentas cobradas; las puestas a mano, no.
  if (m.categoria === 'Ventas del día') return m.de_caja ? null : 'venta';
  return 'ingreso';
}

// ---------- texto ----------
const pesos = n => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('es-CO')}`;
const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const juntar = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);
const suma = (l, k = 'total') => l.reduce((t, x) => t + (x[k] || 0), 0);
const mayor = (l, k) => l.reduce((a, x) => (!a || x[k] > a[k] ? x : a), null);

function frasesNegocio(b, rg, comparar) {
  const f = [];
  const { actual: a, anterior: p } = b;
  const cuando = { semana: rg.titulo, trimestre: `de ${rg.titulo}` }[rg.periodo] || `en ${rg.titulo}`;
  if (!a.ventas && !a.gastos) return [{ tono: 'info', texto: `${b.nombre} no tiene ventas ni gastos anotados ${cuando}.` }];
  const cambio = comparar && p.ventas > 0 ? pct(b.comparado.ventas, p.ventas) : null;
  const llevar = rg.en_curso ? 'lleva vendidos' : 'vendió';
  const contra = `que ${rg.periodo === 'semana' ? '' : 'en '}${rg.anterior.titulo}${rg.en_curso ? ' a esta altura' : ''}`;
  f.push({
    tono: cambio === null || Math.abs(cambio) < 3 ? 'info' : cambio > 0 ? 'bien' : 'mal',
    texto: `${b.nombre} ${llevar} ${pesos(a.ventas)} ${cuando}${cambio === null ? '' : Math.abs(cambio) < 3 ? `, casi lo mismo ${contra}` : `, ${Math.abs(cambio)}% ${cambio > 0 ? 'más' : 'menos'} ${contra}`}.`,
  });
  if (a.gastos > 0) {
    const cada = a.entradas > 0 ? Math.round((a.ganancia / a.entradas) * 100) : 0;
    f.push(a.ganancia >= 0
      ? { tono: 'bien', texto: `Después de gastos le ${rg.en_curso ? 'quedan' : 'quedaron'} ${pesos(a.ganancia)}: ${cada} de cada 100 pesos que entraron.` }
      : { tono: 'mal', texto: `Gastó ${pesos(-a.ganancia)} más de lo que le entró.` });
  } else f.push({ tono: 'ojo', texto: `No hay gastos anotados de ${b.nombre}: todavía no se puede saber la ganancia.` });
  return f;
}

// ---------- todo junto ----------
async function construir(pool, { periodo, ref, negocioId, hoy }) {
  if (!PERIODOS.includes(periodo)) periodo = 'mes';
  const { rows: todos } = await pool.query('SELECT id, nombre, color, tipo, metas FROM negocios WHERE activo ORDER BY id');
  const negocios = negocioId ? todos.filter(n => n.id === Number(negocioId)) : todos;
  const ids = negocios.map(n => n.id);
  // El día de hoy se compara cuando ya cerró: a media mañana siempre iría perdiendo.
  const { rows: [t] } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE estado = 'abierto')::int AS abiertas, COUNT(*)::int AS cajas FROM turnos_caja t
     WHERE negocio_id = ANY($1) AND NOT descartado AND ${diaTurno('t')} = $2`, [ids, hoy]);
  const rg = rangoPeriodo(periodo, ref || hoy, hoy, t.cajas && !t.abiertas ? hoy : masDias(hoy, -1));
  const ant = rg.anterior;
  const hace11 = masMeses(primero(rg.hasta), -11);
  const desdeSerie = [hace11, ant.desde, masDias(rg.hasta, -34)].sort()[0];
  const d = await leer(pool, ids, rg, desdeSerie);

  // Se compara solo si la app ya se usaba en todo el periodo anterior.
  const inicio = id => d.inicios.find(i => i.negocio_id === id)?.dia || null;
  const estadoAnterior = id => { const i = inicio(id); return rg.comparado < rg.desde ? 'empieza' : !i || i > ant.hasta ? 'sin_datos' : i > masDias(ant.desde, 3) ? 'incompleto' : 'completo'; };
  const estados = ids.map(estadoAnterior);
  const comparacion = estados.length && estados.every(e => e === 'completo') ? 'completo' : rg.comparado < rg.desde ? 'empieza' : estados.every(e => e === 'sin_datos') ? 'sin_datos' : 'incompleto';
  const inicios = d.inicios.map(i => i.dia).sort();

  const movs = d.movs.map(m => ({ ...m, clase: clase(m) })).filter(m => m.clase);
  const entre = (l, a, b) => l.filter(x => x.dia >= a && x.dia <= b);
  function totales(filtro, a, b) {
    const v = entre(d.ventas, a, b).filter(filtro), m = entre(movs, a, b).filter(filtro);
    const de = k => suma(m.filter(x => x.clase === k));
    const cobrado = suma(v), cuentas = suma(v, 'cuentas');
    const ventas = cobrado + de('venta'), otros = de('ingreso'), gastos = de('gasto');
    return { ventas, otros, entradas: ventas + otros, gastos, ganancia: ventas + otros - gastos, cuentas,
      promedio: cuentas ? Math.round(cobrado / cuentas) : 0, dias: new Set(v.filter(x => x.total > 0).map(x => x.negocio_id + x.dia)).size };
  }
  const del = id => x => x.negocio_id === id;
  const mios = x => ids.includes(x.negocio_id);

  const lista = negocios.map(n => ({
    id: n.id, nombre: n.nombre, color: n.color, metas: n.metas || {}, inicio: inicio(n.id), comparacion: estadoAnterior(n.id),
    actual: totales(del(n.id), rg.desde, rg.hasta), comparado: totales(del(n.id), rg.desde, rg.comparado), anterior: totales(del(n.id), ant.desde, ant.hasta),
  }));
  const total = { actual: totales(mios, rg.desde, rg.hasta), comparado: totales(mios, rg.desde, rg.comparado), anterior: totales(mios, ant.desde, ant.hasta) };

  // ---- evolución: por día, por semana o por mes ----
  const ventaDia = (id, a, b) => suma(entre(d.ventas, a, b).filter(del(id))) + suma(entre(movs, a, b).filter(x => x.negocio_id === id && x.clase === 'venta'));
  const serie = [];
  for (let f = rg.desde; f <= rg.hasta;) {
    const fin = ['semana', 'mes'].includes(rg.periodo) ? f : rg.periodo === 'trimestre' ? masDias(lunesDe(f), 6) : finDeMes(f);
    const hasta = fin > rg.hasta ? rg.hasta : fin;
    serie.push({ desde: f, hasta, valores: ids.map(id => ventaDia(id, f, hasta)) });
    f = masDias(fin, 1);
  }
  const meses = [];
  for (let k = 0; k < 12; k++) {
    const m = masMeses(hace11, k);
    if (inicios.length && finDeMes(m) < inicios[0]) continue;
    const fin = finDeMes(m) > rg.hasta ? rg.hasta : finDeMes(m);
    meses.push({ mes: m, en_curso: fin < finDeMes(m), negocios: ids.map(id => { const t = totales(del(id), m, fin); return { ventas: t.ventas, gastos: t.gastos, ganancia: t.ganancia }; }) });
  }

  // ---- días de la semana (promedio de los días que abrieron) y horas ----
  const actuales = entre(d.ventas, rg.desde, rg.hasta).filter(v => v.total > 0);
  const semana = DIAS.map((nombre, k) => ({ nombre, negocios: ids.map(id => {
    const l = actuales.filter(v => v.negocio_id === id && diaSemana(v.dia) === k + 1);
    return { promedio: l.length ? Math.round(suma(l) / l.length) : 0, dias: l.length };
  }) }));
  const conHora = [...Array(24).keys()].map(k => (k + 6) % 24); // la jornada empieza a las 6 a. m.
  const horas = conHora.map(h => ({ hora: h, negocios: ids.map(id => d.horas.find(x => x.negocio_id === id && x.hora === h)?.cuentas || 0) }));
  while (horas.length && !horas[0].negocios.some(Boolean)) horas.shift();
  while (horas.length && !horas[horas.length - 1].negocios.some(Boolean)) horas.pop();

  const agrupar = (l, clave) => {
    const m = new Map();
    for (const x of l) { const g = m.get(x[clave]) || { nombre: x[clave], total: 0, cuentas: 0 }; g.total += x.total; g.cuentas += x.cuentas || 0; m.set(x[clave], g); }
    return [...m.values()].sort((a, b) => b.total - a.total);
  };

  // ---- a este ritmo ----
  // Lo que falta del mes, con el promedio de cada día de la semana en las
  // últimas 4 semanas (los días que no abren cuentan como cero).
  let proyeccion = null;
  if (rg.periodo === 'mes' && rg.en_curso) {
    proyeccion = lista.map(n => {
      if (!n.inicio || rg.hasta === rg.fin) return null;
      const desde = [masDias(hoy, -28), n.inicio].sort()[1];
      if (diasEntre(desde, hoy) < 7) return null;
      const promedio = k => {
        let total = 0, veces = 0;
        for (let f = desde; f < hoy; f = masDias(f, 1)) if (diaSemana(f) === k) { total += ventaDia(n.id, f, f); veces++; }
        return veces ? total / veces : 0;
      };
      const porDia = DIAS.map((_, k) => promedio(k + 1));
      let falta = Math.max(0, porDia[diaSemana(hoy) - 1] - ventaDia(n.id, hoy, hoy));
      for (let f = masDias(hoy, 1); f <= rg.fin; f = masDias(f, 1)) falta += porDia[diaSemana(f) - 1];
      return { id: n.id, ventas: Math.round(n.actual.ventas + falta) };
    }).filter(Boolean);
  }

  // ---- platos ----
  const vendidos = d.platos.filter(p => p.cantidad > 0);
  const top = k => [...vendidos].sort((a, b) => b[k] - a[k] || a.nombre.localeCompare(b.nombre)).slice(0, 10);
  const comparables = d.platos.filter(p => lista.find(n => n.id === p.negocio_id)?.comparacion === 'completo' && (p.antes >= 3 || p.ahora >= 3));
  const cambios = comparables.map(p => ({ ...p, cambio: p.ahora - p.antes }));
  // "Casi no se venden" solo dice algo si ya hubo varios días de venta.
  const conDias = lista.filter(n => n.actual.dias >= 7).map(n => n.id);
  const quietos = d.menu.filter(m => conDias.includes(m.negocio_id))
    .map(m => ({ ...m, cantidad: vendidos.find(p => p.id === m.id)?.cantidad || 0 })).filter(m => m.cantidad <= 2)
    .sort((a, b) => a.cantidad - b.cantidad || b.precio - a.precio);
  const platos = {
    por_cantidad: top('cantidad'), por_plata: top('total'), total: suma(vendidos),
    suben: cambios.filter(p => p.cambio > 0).sort((a, b) => b.cambio - a.cambio).slice(0, 5),
    bajan: cambios.filter(p => p.cambio < 0).sort((a, b) => a.cambio - b.cambio).slice(0, 5),
    quietos: quietos.slice(0, 15), quietos_total: quietos.length,
    sopas: d.elegidos.filter(e => e.grupo === 'Sopa del día').sort((a, b) => b.cantidad - a.cantidad).slice(0, 8),
    secos: d.elegidos.filter(e => e.grupo === 'Seco del día').sort((a, b) => b.cantidad - a.cantidad).slice(0, 8),
  };

  // ---- gastos ----
  const gastosDe = (a, b) => agrupar(entre(movs, a, b).filter(m => mios(m) && m.clase === 'gasto').map(m => ({ ...m, categoria: m.categoria || 'Sin categoría' })), 'categoria');
  const gastosAntes = gastosDe(ant.desde, ant.hasta);
  const gastosComparados = gastosDe(rg.desde, rg.comparado);
  const gastos = gastosDe(rg.desde, rg.hasta).map(g => ({ nombre: g.nombre, total: g.total, comparado: gastosComparados.find(x => x.nombre === g.nombre)?.total || 0, antes: gastosAntes.find(x => x.nombre === g.nombre)?.total || 0 }));
  const subio = comparacion === 'completo' ? mayor(gastos.map(g => ({ ...g, cambio: g.comparado - g.antes })).filter(g => g.cambio > 0 && g.antes > 0), 'cambio') : null;

  // Lo de Yoni y lo que no es de ningún negocio: solo en el balance general.
  const actualMovs = entre(movs, rg.desde, rg.hasta);
  const balance = negocioId ? null : {
    ganancia: total.actual.ganancia,
    generales: suma(actualMovs.filter(m => m.clase === 'gasto' && !mios(m))),
    ingresos_generales: suma(actualMovs.filter(m => ['ingreso', 'venta'].includes(m.clase) && !mios(m))),
    retiros: suma(actualMovs.filter(m => m.clase === 'retiro')),
    aportes: suma(actualMovs.filter(m => m.clase === 'aporte')),
  };
  if (balance) balance.queda = balance.ganancia + balance.ingresos_generales - balance.generales - balance.retiros + balance.aportes;

  // ---- control ----
  const ahora = Date.now();
  const fiados = d.fiado.map(c => ({ id: c.id, negocio_id: c.negocio_id, nombre: c.nombre, saldo: c.saldo, ha_abonado: !!c.ultimo_abono, dias: Math.max(0, Math.floor((ahora - new Date(c.quieto_desde)) / 86400000)) }));
  const control = {
    faltantes: suma(d.cajas.filter(c => c.diferencia < 0).map(c => ({ total: -c.diferencia }))),
    sobrantes: suma(d.cajas.filter(c => c.diferencia > 0).map(c => ({ total: c.diferencia }))),
    cajas: d.cajas.slice(0, 15),
    anuladas: { cantidad: d.anuladas.length, total: suma(d.anuladas), lista: d.anuladas.slice(0, 10) },
    descuentos: { cantidad: suma(d.descuentos, 'cuentas'), total: suma(d.descuentos) },
    fiado: { total: suma(fiados, 'saldo'), clientes: fiados.length, lista: fiados.slice(0, 10) },
  };

  // ---- frases ----
  const frases = lista.flatMap(n => frasesNegocio(n, rg, n.comparacion === 'completo'));
  const mejor = mayor(actuales, 'total');
  if (mejor && actuales.length > 2) {
    const n = lista.length > 1 ? ` (${lista.find(x => x.id === mejor.negocio_id).nombre})` : '';
    frases.push({ tono: 'info', texto: `El mejor día fue el ${DIAS[diaSemana(mejor.dia) - 1]} ${corta(mejor.dia)}${n}: ${pesos(mejor.total)}.` });
  }
  if (platos.por_cantidad[0]) frases.push({ tono: 'info', texto: `Lo que más sale es ${platos.por_cantidad[0].nombre}: ${platos.por_cantidad[0].cantidad} vendidos.` });

  // Cosas para mirar, con la pantalla donde se arreglan.
  const mirar = [];
  const ojo = (texto, url, negocio) => mirar.push({ texto, url, negocio_id: negocio || null });
  for (const n of lista) {
    const suyas = l => suma(l.filter(x => x.negocio_id === n.id));
    const sin = suyas(d.compras), debe = suyas(d.porPagar);
    const enPedidos = suyas(d.porPagar.filter(x => !x.es_compra));
    if (sin > 0) ojo(`${n.nombre}: hay ${pesos(sin)} de compras pagadas que no están en Finanzas. La ganancia sale más alta de lo real.`, '/dia', n.id);
    if (debe > 0 && rg.en_curso) ojo(`${n.nombre} debe ${pesos(debe)} de compras y pedidos: todavía no están restados de la ganancia.`, enPedidos > debe / 2 ? '/proveedores' : '/dia', n.id);
    // Los gastos fijos se pagan por mes: en una semana suelta no se echan de menos.
    if (rg.periodo !== 'semana' && n.actual.ventas > 0 && (!rg.en_curso || diasEntre(rg.desde, hoy) >= 9)) {
      const hay = c => entre(movs, rg.desde, rg.hasta).some(m => m.negocio_id === n.id && m.categoria === c);
      const faltan = [['Arriendo', 'arriendo'], ['Servicios públicos', 'servicios públicos'], ['Nómina', 'nómina']].filter(([c]) => !hay(c)).map(([, t]) => t);
      if (faltan.length) ojo(`${n.nombre}: no hay gastos de ${juntar(faltan)} en este periodo. Si ya se pagaron, anótalos para ver la ganancia real.`, '/finanzas', n.id);
    }
  }
  if (control.faltantes > 0) ojo(`En los cierres de caja faltaron ${pesos(control.faltantes)}.`, null);
  if (subio && subio.cambio >= 20000) ojo(`El gasto que más subió fue ${subio.nombre}: ${pesos(subio.cambio)} más que ${rg.periodo === 'semana' ? '' : 'en '}${ant.titulo}.`, null);
  const viejo = rg.en_curso && fiados.find(c => c.dias >= 15);
  if (viejo) ojo(`${viejo.nombre} debe ${pesos(viejo.saldo)} y lleva ${viejo.dias} días sin abonar.`, '/clientes', viejo.negocio_id);

  return {
    hoy, rango: rg, comparacion, inicio: inicios[0] || null, negocios: lista, total, frases, mirar, proyeccion,
    serie, meses, semana, horas, tipos: agrupar(d.pedidos.map(x => ({ ...x })), 'tipo'), metodos: agrupar(d.metodos, 'metodo').map(({ nombre, total }) => ({ nombre, total })),
    platos, gastos, balance, control,
  };
}

// Lo que llega los lunes al celular: la semana que acaba de pasar.
async function resumenSemana(pool, hoy) {
  const e = await construir(pool, { periodo: 'semana', ref: masDias(lunesDe(hoy), -1), hoy });
  if (!e.total.actual.ventas) return null;
  const cuerpo = [];
  for (const n of e.negocios.filter(x => x.actual.ventas > 0)) {
    const c = n.comparacion === 'completo' ? pct(n.actual.ventas, n.anterior.ventas) : null;
    cuerpo.push(`• ${n.nombre}: vendió ${pesos(n.actual.ventas)}${c === null || !c ? '' : ` (${Math.abs(c)}% ${c > 0 ? 'más' : 'menos'})`}, le ${n.actual.ganancia < 0 ? 'faltaron' : 'quedaron'} ${pesos(Math.abs(n.actual.ganancia))}`);
  }
  if (e.platos.por_cantidad[0]) cuerpo.push(`• Lo que más salió: ${e.platos.por_cantidad[0].nombre}`);
  if (e.control.faltantes > 0) cuerpo.push(`• En los cierres faltaron ${pesos(e.control.faltantes)}`);
  return { titulo: `Así te fue la semana: ${pesos(e.total.actual.ventas)} en ventas`, cuerpo: cuerpo.join('\n'), url: `/estadisticas?periodo=semana&ref=${e.rango.desde}` };
}

module.exports = { construir, resumenSemana, rangoPeriodo, PERIODOS, SIN_ANOTAR };
