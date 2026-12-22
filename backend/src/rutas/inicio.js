// Inicio con indicadores (cómo va hoy cada negocio y la comparación con la
// semana pasada), centro de avisos y registro de celulares para recibir
// notificaciones.
//
// "Día de negocio": la noche de la discoteca termina de madrugada, así que
// una caja abierta antes de las 6 a. m. cuenta para el día anterior.
const express = require('express');
const { pool } = require('../db');
const { autenticar, puedeVerNegocio, requiereRol } = require('../middleware/auth');
const { masDias, lunesDe, hoyColombia } = require('../helpers/fechas');
const { resumenTurno } = require('./caja');
const { calcularNomina } = require('./personal');
const { proveedoresDe } = require('./inventario');
const { llavePublica, enviar } = require('../helpers/notificaciones');

const r = express.Router();
r.use(autenticar);

const DIA = `((t.abierto_en AT TIME ZONE 'America/Bogota') - interval '6 hours')::date`;
const HORAS_OLVIDADA = 16;
const diaNegocio = () => new Date(Date.now() - 11 * 3600000).toISOString().slice(0, 10);

async function negociosDe(usuario) {
  const { rows } = await pool.query('SELECT id, nombre, color, tipo, pedidos_qr, llamar_qr FROM negocios WHERE activo ORDER BY id');
  return rows.filter(n => puedeVerNegocio(usuario, n.id));
}

// ==================== INDICADORES ====================
r.get('/inicio', requiereRol('admin'), async (req, res) => {
  const negocios = await negociosDe(req.usuario);
  const ids = negocios.map(n => n.id);
  const hoy = diaNegocio();
  const lunes = lunesDe(hoy);
  const desde = masDias(hoy, -13); // cubre también la semana pasada completa hasta hoy − 7
  const [ventas, ultimos, cierres, platos, eventos, reservas] = await Promise.all([
    pool.query(
      `SELECT c.negocio_id, ${DIA} AS dia, SUM(p.monto)::float AS ventas, COUNT(DISTINCT c.id)::int AS cuentas
       FROM cuenta_pagos p JOIN cuentas_mesa c ON c.id = p.cuenta_id JOIN turnos_caja t ON t.id = c.turno_caja_id
       WHERE c.estado = 'pagada' AND c.negocio_id = ANY($1) AND t.abierto_en >= ($2::date - 1)::timestamp AT TIME ZONE 'America/Bogota'
       GROUP BY 1, 2`, [ids, desde]),
    pool.query(
      `SELECT DISTINCT ON (t.negocio_id) t.*, ${DIA} AS dia FROM turnos_caja t
       WHERE t.negocio_id = ANY($1) ORDER BY t.negocio_id, t.abierto_en DESC`, [ids]),
    pool.query(
      `SELECT DISTINCT ON (t.negocio_id) t.negocio_id, t.estado, ${DIA} AS dia, t.efectivo_entregado::float AS entregado,
              (t.efectivo_contado - t.efectivo_esperado)::float AS diferencia
       FROM turnos_caja t WHERE t.negocio_id = ANY($1) AND t.estado <> 'abierto' ORDER BY t.negocio_id, t.cerrado_en DESC`, [ids]),
    pool.query(
      `SELECT c.negocio_id, i.nombre,
              COALESCE(SUM(i.cantidad) FILTER (WHERE ${DIA} >= $2), 0)::int AS semana,
              COALESCE(SUM(i.cantidad) FILTER (WHERE ${DIA} < $2), 0)::int AS antes
       FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id JOIN turnos_caja t ON t.id = c.turno_caja_id
       WHERE c.estado = 'pagada' AND c.negocio_id = ANY($1) AND i.menu_item_id IS NOT NULL
         AND i.estado NOT IN ('anulado', 'por_confirmar')
         AND ${DIA} BETWEEN $2::date - 7 AND $3::date AND (${DIA} >= $2 OR ${DIA} <= $3::date - 7)
       GROUP BY 1, 2`, [ids, lunes, hoy]),
    pool.query(
      `SELECT negocio_id, nombre, cobra_cover, cover::float AS cover FROM eventos WHERE activo AND fecha = $1 AND negocio_id = ANY($2)`, [hoy, ids]),
    pool.query(
      `SELECT negocio_id, COUNT(*)::int AS cantidad, COALESCE(SUM(personas), 0)::int AS personas,
              COUNT(*) FILTER (WHERE estado = 'pendiente')::int AS pendientes, COUNT(*) FILTER (WHERE estado = 'llego')::int AS llegaron
       FROM reservas WHERE fecha = $1 AND estado IN ('pendiente', 'confirmada', 'llego') AND negocio_id = ANY($2) GROUP BY 1`, [hoy, ids]),
  ]);

  const suma = (lista, d1, d2) => lista.filter(v => v.dia >= d1 && v.dia <= d2).reduce((a, v) => a + v.ventas, 0);
  const resultado = [];
  for (const n of negocios) {
    const suyas = ventas.rows.filter(v => v.negocio_id === n.id);
    const dias = [];
    for (let d = desde; d <= hoy; d = masDias(d, 1)) {
      const v = suyas.find(x => x.dia === d);
      dias.push({ fecha: d, ventas: v?.ventas || 0, cuentas: v?.cuentas || 0 });
    }
    const t = ultimos.rows.find(x => x.negocio_id === n.id);
    let caja = { estado: 'sin_abrir', ventas: 0, cuentas: 0 };
    if (t?.estado === 'abierto') {
      const res = await resumenTurno(pool, t);
      caja = {
        estado: 'abierta', desde: t.abierto_en, dia: t.dia,
        olvidada: Date.now() - new Date(t.abierto_en).getTime() > HORAS_OLVIDADA * 3600000,
        ventas: res.ventas_total, cuentas: res.cuentas_pagadas,
        abiertas: res.cuentas_abiertas, abiertas_total: res.cuentas_abiertas_total,
      };
    } else if (t && t.dia === hoy) {
      const v = dias[dias.length - 1];
      caja = { estado: t.estado === 'recibido' ? 'recibida' : 'cerrada', ventas: v.ventas, cuentas: v.cuentas };
    }
    const cierre = cierres.rows.find(x => x.negocio_id === n.id) || null;
    const mios = platos.rows.filter(p => p.negocio_id === n.id && p.semana > 0)
      .sort((a, b) => b.semana - a.semana || a.nombre.localeCompare(b.nombre)).slice(0, 5)
      .map(({ nombre, semana, antes }) => ({ nombre, semana, antes }));
    resultado.push({
      ...n,
      caja,
      mismo_dia_semana_pasada: dias.find(d => d.fecha === masDias(hoy, -7))?.ventas || 0,
      semana: { actual: suma(suyas, lunes, hoy), anterior: suma(suyas, masDias(lunes, -7), masDias(hoy, -7)) },
      dias,
      ultimo_cierre: cierre && { dia: cierre.dia, estado: cierre.estado, entregado: cierre.entregado, diferencia: cierre.diferencia },
      evento: eventos.rows.find(e => e.negocio_id === n.id) || null,
      reservas: reservas.rows.find(x => x.negocio_id === n.id) || null,
      platos: mios,
    });
  }
  res.set('Cache-Control', 'no-store').json({ hoy, lunes, negocios: resultado });
});

// ==================== AVISOS ====================
// Lo que necesita atención ahora. nivel: rojo (urgente), amarillo (hoy), info.
async function avisosPara(usuario) {
  const esAdmin = usuario.rol === 'admin';
  const negocios = await negociosDe(usuario);
  const ids = negocios.map(n => n.id);
  const de = id => negocios.find(n => n.id === id);
  const lista = [];
  const agregar = (nivel, clave, titulo, detalle, url, negocio) =>
    lista.push({ id: clave, nivel, titulo, detalle, url, negocio_id: negocio?.id || null, color: negocio?.color || null });
  const hoy = diaNegocio();
  const pesos = n => '$' + Math.round(n).toLocaleString('es-CO');

  const [cajas, barra, reservas] = await Promise.all([
    pool.query(
      `SELECT t.id, t.negocio_id, t.estado, t.abierto_en, t.efectivo_entregado::float AS entregado,
              (t.efectivo_contado - t.efectivo_esperado)::float AS diferencia
       FROM turnos_caja t WHERE t.negocio_id = ANY($1)
         AND ((t.estado = 'abierto' AND t.abierto_en < now() - interval '${HORAS_OLVIDADA} hours') OR ($2 AND t.estado = 'cerrado'))
       ORDER BY t.abierto_en`, [ids, esAdmin]),
    pool.query(
      `SELECT n.id AS negocio_id,
              (SELECT COUNT(DISTINCT i.cuenta_id) FROM cuenta_items i JOIN cuentas_mesa c ON c.id = i.cuenta_id
               WHERE c.negocio_id = n.id AND c.estado = 'abierta' AND i.estado = 'por_confirmar')::int AS nuevos,
              (SELECT COUNT(*) FROM llamados l WHERE l.negocio_id = n.id AND l.atendido_en IS NULL)::int AS llamados
       FROM negocios n WHERE n.id = ANY($1)`, [ids]),
    pool.query(
      `SELECT negocio_id, COUNT(*)::int AS cantidad, COALESCE(SUM(personas), 0)::int AS personas,
              COUNT(*) FILTER (WHERE estado = 'pendiente')::int AS pendientes
       FROM reservas WHERE fecha = $1 AND estado IN ('pendiente', 'confirmada') AND negocio_id = ANY($2) GROUP BY 1`, [hoy, ids]),
  ]);

  for (const t of cajas.rows) {
    const n = de(t.negocio_id);
    if (t.estado === 'abierto') {
      const fecha = new Date(t.abierto_en).toLocaleString('es-CO', { timeZone: 'America/Bogota', weekday: 'short', hour: 'numeric', minute: '2-digit' });
      agregar('rojo', `caja-olvidada-${t.id}`, `${n.nombre}: la caja sigue abierta`, `Abierta desde el ${fecha} · hay que cerrarla y entregar cuentas`, '/caja', n);
    } else {
      const dif = Math.round(t.diferencia || 0);
      agregar(dif < 0 ? 'rojo' : 'amarillo', `caja-recibir-${t.id}`, `${n.nombre} entregó la caja`,
        `Recibe ${pesos(t.entregado || 0)} en efectivo${dif < 0 ? ` · faltaron ${pesos(-dif)}` : dif > 0 ? ` · sobraron ${pesos(dif)}` : ' · cuadró'}`, '/caja', n);
    }
  }
  for (const b of barra.rows) {
    const n = de(b.negocio_id);
    if (b.llamados) agregar('rojo', `llamados-${n.id}`, `${n.nombre}: ${b.llamados} mesa${b.llamados === 1 ? '' : 's'} llamando`, 'Al mesero o pidiendo la cuenta', '/barra', n);
    if (b.nuevos) agregar('amarillo', `qr-${n.id}`, `${n.nombre}: ${b.nuevos} pedido${b.nuevos === 1 ? '' : 's'} por QR sin confirmar`, 'Confírmalos para que se preparen', '/barra', n);
  }
  for (const x of reservas.rows) {
    const n = de(x.negocio_id);
    agregar(x.pendientes ? 'amarillo' : 'info', `reservas-${n.id}`, `${n.nombre}: ${x.cantidad} reserva${x.cantidad === 1 ? '' : 's'} hoy`,
      `${x.personas} personas${x.pendientes ? ` · ${x.pendientes} sin anticipo ni confirmar` : ''}`, '/reservas', n);
  }

  if (esAdmin) {
    const nomina = await calcularNomina(pool, { negocioId: null, soloPorTurno: false });
    for (const [estado, nivel, uno, varios] of [['vencido', 'rojo', 'vencido', 'vencidos'], ['hoy', 'amarillo', 'para hoy', 'para hoy']]) {
      const l = nomina.filter(x => x.estado === estado);
      if (l.length) {
        agregar(nivel, `nomina-${estado}`, l.length === 1 ? `1 pago de personal ${uno}` : `${l.length} pagos de personal ${varios}`,
          `${l.slice(0, 3).map(x => x.nombre).join(', ')}${l.length > 3 ? '…' : ''} · ${pesos(l.reduce((a, x) => a + x.monto, 0))}`, '/personal?ver=nomina');
      }
    }
  }

  const { rows: deudas } = await pool.query(
    `SELECT pe.negocio_id, pr.nombre, pe.total::float AS total, pe.fecha_limite_pago AS limite
     FROM pedidos_proveedor pe JOIN proveedores pr ON pr.id = pe.proveedor_id
     WHERE pe.estado = 'recibido' AND NOT pe.pagado AND pe.fecha_limite_pago <= $1 AND pe.negocio_id = ANY($2)
     ORDER BY pe.fecha_limite_pago`, [hoyColombia(), ids]);
  const hoyCal = hoyColombia();
  for (const [filtro, nivel, uno, varios] of [[d => d.limite < hoyCal, 'rojo', 'vencido', 'vencidos'], [d => d.limite === hoyCal, 'amarillo', 'que vence hoy', 'que vencen hoy']]) {
    const l = deudas.filter(filtro);
    if (l.length) {
      agregar(nivel, `proveedores-${nivel}`, l.length === 1 ? `1 pago a proveedores ${uno}` : `${l.length} pagos a proveedores ${varios}`,
        `${[...new Set(l.map(x => x.nombre))].slice(0, 3).join(', ')} · ${pesos(l.reduce((a, x) => a + x.total, 0))}`, '/proveedores');
    }
  }
  for (const n of negocios) {
    const toca = (await proveedoresDe(pool, n.id)).filter(p => p.toca_pedir);
    if (toca.length) agregar('info', `pedir-${n.id}`, `${n.nombre}: toca pedir`, toca.map(p => p.nombre).join(', '), '/proveedores', n);
  }

  if (esAdmin) {
    const { rows: ag } = await pool.query(
      `SELECT tipo, titulo, to_char(fecha, 'YYYY-MM-DD') AS fecha, to_char(hora_inicio, 'HH24:MI') AS hora, hecho
       FROM compromisos WHERE usuario_id = $1 AND activo AND (fecha = $2 OR (fecha < $2 AND NOT hecho AND tipo IN ('pago', 'pendiente')))
       ORDER BY fecha, hora_inicio NULLS FIRST`, [usuario.id, hoyColombia()]);
    const atrasados = ag.filter(x => x.fecha < hoyColombia());
    const deHoy = ag.filter(x => x.fecha === hoyColombia() && !x.hecho);
    if (atrasados.length) {
      agregar('rojo', 'agenda-atrasados', atrasados.length === 1 ? '1 pendiente atrasado en tu agenda' : `${atrasados.length} pendientes atrasados en tu agenda`,
        atrasados.slice(0, 3).map(x => x.titulo).join(', '), '/agenda');
    }
    if (deHoy.length) {
      const hora = h => { const [a, m] = h.split(':').map(Number); return `${a % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${a < 12 ? 'a. m.' : 'p. m.'}`; };
      agregar('info', 'agenda-hoy', `Hoy en tu agenda: ${deHoy.length} compromiso${deHoy.length === 1 ? '' : 's'}`,
        deHoy.slice(0, 3).map(x => (x.hora ? hora(x.hora) + ' ' : '') + x.titulo).join(' · '), '/agenda');
    }

    // Lo que pidieron por el enlace de una lista y Yoni todavía no ha visto.
    const { rows: pedidos } = await pool.query(
      `SELECT l.id, l.titulo, COUNT(*)::int AS n, string_agg(DISTINCT i.pedido_por, ', ') AS quienes,
              string_agg(i.texto, ', ' ORDER BY i.id) AS que
       FROM lista_items i JOIN listas l ON l.id = i.lista_id
       WHERE l.usuario_id = $1 AND l.activo AND i.activo AND NOT i.visto GROUP BY l.id`, [usuario.id]);
    for (const p of pedidos) {
      agregar('amarillo', `lista-pedidos-${p.id}`, `${p.quienes} ${p.n === 1 ? 'pidió algo' : `pidieron ${p.n} cosas`} para ${p.titulo}`,
        p.que.slice(0, 120), `/agenda?lista=${p.id}`);
    }

    // Listas de una actividad que es hoy o mañana y todavía tienen cosas sin hacer.
    const { rows: listas } = await pool.query(
      `SELECT l.id, l.titulo, to_char(COALESCE(c.fecha, l.fecha), 'YYYY-MM-DD') AS fecha,
              COUNT(i.id) FILTER (WHERE NOT i.hecho)::int AS faltan
       FROM listas l LEFT JOIN compromisos c ON c.id = l.compromiso_id AND c.activo
       LEFT JOIN lista_items i ON i.lista_id = l.id AND i.activo
       WHERE l.usuario_id = $1 AND l.activo AND NOT l.archivada AND COALESCE(c.fecha, l.fecha) BETWEEN $2 AND $3
       GROUP BY l.id, c.fecha HAVING COUNT(i.id) FILTER (WHERE NOT i.hecho) > 0`, [usuario.id, hoyColombia(), masDias(hoyColombia(), 1)]);
    for (const l of listas) {
      const cuando = l.fecha === hoyColombia() ? 'hoy' : 'mañana';
      agregar(cuando === 'hoy' ? 'amarillo' : 'info', `lista-${l.id}`, `${l.titulo} es ${cuando}: ${l.faltan === 1 ? 'falta 1 cosa' : `faltan ${l.faltan} cosas`}`,
        'Toca para ver la lista', `/agenda?lista=${l.id}`);
    }
  }

  const orden = { rojo: 0, amarillo: 1, info: 2 };
  return lista.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}

r.get('/avisos', async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await avisosPara(req.usuario));
});

// ==================== NOTIFICACIONES AL CELULAR ====================
r.get('/push/clave', async (_req, res) => {
  res.json({ clave: await llavePublica() });
});

r.get('/push/estado', async (req, res) => {
  const { rows: [x] } = await pool.query('SELECT COUNT(*)::int AS n FROM push_suscripciones WHERE usuario_id = $1', [req.usuario.id]);
  res.json({ celulares: x.n });
});

r.post('/push/suscribir', async (req, res) => {
  const { endpoint, keys } = req.body || {};
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !keys?.p256dh || !keys?.auth) {
    return res.status(400).json({ error: 'Suscripción inválida' });
  }
  const dispositivo = typeof req.body.dispositivo === 'string' ? req.body.dispositivo.slice(0, 120) : null;
  await pool.query(
    `INSERT INTO push_suscripciones (usuario_id, endpoint, p256dh, auth, dispositivo) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (endpoint) DO UPDATE SET usuario_id = $1, p256dh = $3, auth = $4, dispositivo = $5`,
    [req.usuario.id, endpoint, String(keys.p256dh).slice(0, 200), String(keys.auth).slice(0, 100), dispositivo]);
  res.status(201).json({ ok: true });
});

r.post('/push/quitar', async (req, res) => {
  await pool.query('DELETE FROM push_suscripciones WHERE endpoint = $1 AND usuario_id = $2', [String(req.body?.endpoint || ''), req.usuario.id]);
  res.json({ ok: true });
});

r.post('/push/probar', async (req, res) => {
  const x = await enviar({ usuarios: [req.usuario.id] }, {
    titulo: '¡Listo! 🔔', cuerpo: 'Así te van a llegar los avisos de YoniWork.', url: '/avisos', etiqueta: 'prueba', urgente: true,
  });
  if (!x.suscripciones) return res.status(400).json({ error: 'Este usuario no tiene celulares con notificaciones activas' });
  res.json(x);
});

module.exports = r;
module.exports.avisosPara = avisosPara;
module.exports.diaNegocio = diaNegocio;
