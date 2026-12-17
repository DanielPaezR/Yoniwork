// El día del encargado: ciclo del menú del día, tareas (las de todos los
// días y las que surgen) y las compras que paga Yoni (legumbres, la tienda
// de al lado, mercancía…), más lo que se vende y se compra afuera (café).
const express = require('express');
const { pool } = require('../db');
const { autenticar, requiereRol, puedeVerNegocio } = require('../middleware/auth');
const { hoyColombia, masDias, diaSemana } = require('../helpers/fechas');

const r = express.Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const porRef = ref => (UUID_RE.test(ref) ? ['client_uuid', ref] : ['id', Number(ref) || 0]);
const texto = (v, max) => String(v ?? '').trim().slice(0, max);

function negocioDe(req, res) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  if (!id) { res.status(400).json({ error: 'Elige el negocio' }); return null; }
  if (!puedeVerNegocio(req.usuario, id)) { res.status(403).json({ error: 'No tienes acceso a este negocio' }); return null; }
  return id;
}
const fechaDe = v => (FECHA_RE.test(v || '') ? v : hoyColombia());

// ==================== ciclo del menú del día ====================
// Fechas que cubre un ciclo de n días desde "inicio" (sin domingos si se saltan).
function fechasCiclo(inicio, n, saltaDomingo) {
  const l = [];
  for (let f = inicio; l.length < n; f = masDias(f, 1)) {
    if (!(saltaDomingo && diaSemana(f) === 7)) l.push(f);
  }
  return l;
}
const textoDia = platos => platos.map(p => (p.incluye ? `• ${p.nombre}: ${p.incluye}` : `• ${p.nombre}`)).join('\n');

async function cicloDe(db, negocioId) {
  const { rows: [c] } = await db.query(
    `SELECT id, to_char(inicio, 'YYYY-MM-DD') AS inicio, salta_domingo FROM menu_ciclos WHERE negocio_id = $1 AND activo`, [negocioId]);
  if (!c) return null;
  const { rows } = await db.query('SELECT dia, platos FROM menu_ciclo_dias WHERE ciclo_id = $1 ORDER BY dia', [c.id]);
  const hoy = hoyColombia();
  const fechas = fechasCiclo(c.inicio, rows.length, c.salta_domingo);
  const dias = rows.map((d, i) => ({ dia: i + 1, fecha: fechas[i], platos: d.platos || [] }));
  const fin = fechas[fechas.length - 1] || null;
  const deHoy = dias.find(d => d.fecha === hoy) || null;
  const faltan = fin ? fechas.filter(f => f > hoy).length : 0;
  return { ...c, dias, fin, hoy, dia_hoy: deHoy?.dia || null, faltan };
}

// Lo que se manda como menú de hoy: lo que escribieron, o si no, el del ciclo.
async function menuDeHoy(negocioId) {
  const hoy = hoyColombia();
  const { rows: [m] } = await pool.query('SELECT texto FROM menu_dia WHERE negocio_id = $1 AND fecha = $2', [negocioId, hoy]);
  if (m?.texto) return m.texto;
  const c = await cicloDe(pool, negocioId);
  const d = c?.dias.find(x => x.fecha === hoy);
  return d && d.platos.length ? textoDia(d.platos) : '';
}

r.get('/menu-ciclo', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  res.set('Cache-Control', 'no-store').json({ hoy: hoyColombia(), ciclo: await cicloDe(pool, negocioId) });
});

// Guarda el ciclo completo: { negocio_id, inicio, salta_domingo, dias: [{ platos: [{ nombre, incluye }] }] }
r.put('/menu-ciclo', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const b = req.body || {};
  if (!FECHA_RE.test(b.inicio || '')) return res.status(400).json({ error: 'Elige el día en que empieza el ciclo' });
  if (!Array.isArray(b.dias) || !b.dias.length) return res.status(400).json({ error: 'Agrega al menos un día' });
  if (b.dias.length > 90) return res.status(400).json({ error: 'Máximo 90 días por ciclo' });
  const dias = b.dias.map(d => (Array.isArray(d?.platos) ? d.platos : [])
    .map(p => ({ nombre: texto(p?.nombre, 80), incluye: texto(p?.incluye, 200) }))
    .filter(p => p.nombre).slice(0, 15));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let { rows: [c] } = await client.query('SELECT id FROM menu_ciclos WHERE negocio_id = $1 AND activo FOR UPDATE', [negocioId]);
    if (c) {
      await client.query('UPDATE menu_ciclos SET inicio = $2, salta_domingo = $3, actualizado_en = now() WHERE id = $1',
        [c.id, b.inicio, Boolean(b.salta_domingo)]);
      await client.query('DELETE FROM menu_ciclo_dias WHERE ciclo_id = $1', [c.id]);
    } else {
      ({ rows: [c] } = await client.query(
        'INSERT INTO menu_ciclos (negocio_id, inicio, salta_domingo) VALUES ($1, $2, $3) RETURNING id',
        [negocioId, b.inicio, Boolean(b.salta_domingo)]));
    }
    for (const [i, platos] of dias.entries()) {
      await client.query('INSERT INTO menu_ciclo_dias (ciclo_id, dia, platos) VALUES ($1, $2, $3)', [c.id, i + 1, JSON.stringify(platos)]);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK'); throw e;
  } finally { client.release(); }
  res.json({ hoy: hoyColombia(), ciclo: await cicloDe(pool, negocioId) });
});

// Volver a empezar el mismo ciclo el día siguiente a que termina (o hoy, si ya pasó).
r.post('/menu-ciclo/repetir', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const c = await cicloDe(pool, negocioId);
  if (!c) return res.status(404).json({ error: 'No hay ciclo' });
  let inicio = c.fin && c.fin >= c.hoy ? masDias(c.fin, 1) : c.hoy;
  if (c.salta_domingo && diaSemana(inicio) === 7) inicio = masDias(inicio, 1);
  await pool.query('UPDATE menu_ciclos SET inicio = $2, actualizado_en = now() WHERE id = $1', [c.id, inicio]);
  res.json({ hoy: hoyColombia(), ciclo: await cicloDe(pool, negocioId) });
});

// ==================== tareas ====================
const COLS_SUELTA = `t.id, t.client_uuid, to_char(t.fecha, 'YYYY-MM-DD') AS fecha, t.titulo, t.hecho, t.hecho_en,
  (SELECT split_part(nombre, ' ', 1) FROM usuarios WHERE id = t.hecho_por) AS hecho_por,
  (SELECT split_part(nombre, ' ', 1) FROM usuarios WHERE id = t.creado_por) AS creado_por`;

r.get('/tareas', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const fecha = fechaDe(req.query.fecha);
  const [rutina, sueltas] = await Promise.all([
    pool.query(
      `SELECT r.id, r.titulo, r.momento, r.orden, h.hecho_en, (h.rutina_id IS NOT NULL) AS hecho,
              (SELECT split_part(nombre, ' ', 1) FROM usuarios WHERE id = h.usuario_id) AS hecho_por
       FROM tareas_rutina r LEFT JOIN tareas_hechas h ON h.rutina_id = r.id AND h.fecha = $2
       WHERE r.negocio_id = $1 AND r.activo
       ORDER BY CASE r.momento WHEN 'apertura' THEN 1 WHEN 'dia' THEN 2 ELSE 3 END, r.orden, r.id`, [negocioId, fecha]),
    // Las de ese día, y las de días anteriores que siguen sin hacerse (o se hicieron ese día).
    pool.query(
      `SELECT ${COLS_SUELTA} FROM tareas_sueltas t
       WHERE t.negocio_id = $1 AND t.activo
         AND (t.fecha = $2 OR (t.fecha < $2 AND (NOT t.hecho OR (t.hecho_en AT TIME ZONE 'America/Bogota')::date = $2)))
       ORDER BY t.hecho, t.fecha, t.id`, [negocioId, fecha]),
  ]);
  res.set('Cache-Control', 'no-store').json({ fecha, rutina: rutina.rows, sueltas: sueltas.rows });
});

// Marcar (o desmarcar) una de todos los días: { fecha, hecho }
r.post('/tareas/rutina/:id', autenticar, async (req, res) => {
  const { rows: [t] } = await pool.query('SELECT negocio_id FROM tareas_rutina WHERE id = $1', [Number(req.params.id) || 0]);
  if (!t || !puedeVerNegocio(req.usuario, t.negocio_id)) return res.status(404).json({ error: 'Esa tarea ya no existe' });
  const fecha = fechaDe(req.body?.fecha);
  if (req.body?.hecho === false) {
    await pool.query('DELETE FROM tareas_hechas WHERE rutina_id = $1 AND fecha = $2', [req.params.id, fecha]);
  } else {
    await pool.query(
      'INSERT INTO tareas_hechas (rutina_id, fecha, usuario_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [req.params.id, fecha, req.usuario.id]);
  }
  res.json({ ok: true });
});

// Cambiar la lista de todos los días: { negocio_id, tareas: [{ id?, titulo, momento }] }
r.put('/tareas/rutina', autenticar, requiereRol('admin', 'encargado'), async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const lista = Array.isArray(req.body?.tareas) ? req.body.tareas : [];
  const limpias = lista.map(t => ({
    id: Number(t?.id) || null, titulo: texto(t?.titulo, 120),
    momento: ['apertura', 'dia', 'cierre'].includes(t?.momento) ? t.momento : 'dia',
  })).filter(t => t.titulo).slice(0, 60);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const quedan = [];
    for (const [i, t] of limpias.entries()) {
      const { rows: [x] } = t.id
        ? await client.query(
          'UPDATE tareas_rutina SET titulo = $3, momento = $4, orden = $5, activo = true WHERE id = $1 AND negocio_id = $2 RETURNING id',
          [t.id, negocioId, t.titulo, t.momento, i])
        : { rows: [] };
      if (x) quedan.push(x.id);
      else {
        const { rows: [n] } = await client.query(
          'INSERT INTO tareas_rutina (negocio_id, titulo, momento, orden) VALUES ($1, $2, $3, $4) RETURNING id',
          [negocioId, t.titulo, t.momento, i]);
        quedan.push(n.id);
      }
    }
    await client.query('UPDATE tareas_rutina SET activo = false WHERE negocio_id = $1 AND NOT (id = ANY($2::int[]))', [negocioId, quedan]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK'); throw e;
  } finally { client.release(); }
  res.json({ ok: true });
});

// Una tarea que surgió: { negocio_id, titulo, fecha?, client_uuid? }
r.post('/tareas', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const titulo = texto(req.body?.titulo, 160);
  if (!titulo) return res.status(400).json({ error: 'Escribe qué hay que hacer' });
  const uuid = UUID_RE.test(req.body?.client_uuid || '') ? req.body.client_uuid : null;
  const { rows: [x] } = await pool.query(
    `INSERT INTO tareas_sueltas (negocio_id, fecha, titulo, creado_por, client_uuid) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (client_uuid) DO UPDATE SET titulo = tareas_sueltas.titulo RETURNING id`,
    [negocioId, fechaDe(req.body?.fecha), titulo, req.usuario.id, uuid]);
  const { rows: [t] } = await pool.query(`SELECT ${COLS_SUELTA} FROM tareas_sueltas t WHERE t.id = $1`, [x.id]);
  res.status(201).json(t);
});

async function sueltaPermitida(req, res) {
  const [col, val] = porRef(req.params.ref);
  const { rows: [t] } = await pool.query(`SELECT id, negocio_id FROM tareas_sueltas WHERE ${col} = $1 AND activo`, [val]);
  if (!t || !puedeVerNegocio(req.usuario, t.negocio_id)) { res.status(404).json({ error: 'Esa tarea ya no existe' }); return null; }
  return t;
}

r.patch('/tareas/:ref', autenticar, async (req, res) => {
  const t = await sueltaPermitida(req, res); if (!t) return;
  const b = req.body || {};
  if (b.titulo !== undefined && texto(b.titulo, 160)) {
    await pool.query('UPDATE tareas_sueltas SET titulo = $2 WHERE id = $1', [t.id, texto(b.titulo, 160)]);
  }
  if (b.hecho !== undefined) {
    await pool.query(
      `UPDATE tareas_sueltas SET hecho = $2, hecho_por = CASE WHEN $2 THEN $3::int END, hecho_en = CASE WHEN $2 THEN now() END WHERE id = $1`,
      [t.id, Boolean(b.hecho), req.usuario.id]);
  }
  const { rows: [x] } = await pool.query(`SELECT ${COLS_SUELTA} FROM tareas_sueltas t WHERE t.id = $1`, [t.id]);
  res.json(x);
});

r.post('/tareas/:ref/quitar', autenticar, async (req, res) => {
  const [col, val] = porRef(req.params.ref);
  const { rows: [t] } = await pool.query(`SELECT id, negocio_id FROM tareas_sueltas WHERE ${col} = $1`, [val]);
  if (t && puedeVerNegocio(req.usuario, t.negocio_id)) await pool.query('UPDATE tareas_sueltas SET activo = false WHERE id = $1', [t.id]);
  res.json({ ok: true });
});

// ==================== compras que paga Yoni ====================
const CONCEPTOS = ['legumbres', 'tienda', 'mercancia', 'otro'];
const COLS_COMPRA = `c.id, c.client_uuid, to_char(c.fecha, 'YYYY-MM-DD') AS fecha, c.concepto, c.detalle, c.valor::float AS valor,
  c.pagado, (SELECT split_part(nombre, ' ', 1) FROM usuarios WHERE id = c.registrado_por) AS registrado_por, c.creado_en`;

r.get('/compras', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const fecha = fechaDe(req.query.fecha);
  const [hoy, pendiente, afuera] = await Promise.all([
    pool.query(`SELECT ${COLS_COMPRA} FROM compras_negocio c WHERE c.negocio_id = $1 AND c.fecha = $2 AND c.activo ORDER BY c.id`, [negocioId, fecha]),
    pool.query(
      `SELECT concepto, SUM(valor)::float AS total, COUNT(*)::int AS n, to_char(MIN(fecha), 'YYYY-MM-DD') AS desde
       FROM compras_negocio WHERE negocio_id = $1 AND activo AND NOT pagado GROUP BY concepto ORDER BY 2 DESC`, [negocioId]),
    // Lo que se vendió y hay que pagar afuera (café): cantidad × lo que cuesta allá.
    pool.query(
      `SELECT m.id, m.nombre, m.costo_afuera::float AS costo, SUM(ci.cantidad)::int AS cantidad,
              (SUM(ci.cantidad) * m.costo_afuera)::float AS total
       FROM cuenta_items ci JOIN cuentas_mesa c ON c.id = ci.cuenta_id JOIN menu_items m ON m.id = ci.menu_item_id
       WHERE c.negocio_id = $1 AND m.costo_afuera IS NOT NULL AND c.estado <> 'anulada'
         AND ci.estado NOT IN ('anulado', 'por_confirmar') AND (ci.creado_en AT TIME ZONE 'America/Bogota')::date = $2
       GROUP BY m.id ORDER BY m.nombre`, [negocioId, fecha]),
  ]);
  const suma = l => l.reduce((s, x) => s + x.total, 0);
  res.set('Cache-Control', 'no-store').json({
    fecha, compras: hoy.rows,
    por_pagar: { total: suma(pendiente.rows), conceptos: pendiente.rows },
    afuera: { items: afuera.rows, total: suma(afuera.rows) },
  });
});

// { negocio_id, concepto, detalle, valor, fecha?, client_uuid? }
r.post('/compras', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const b = req.body || {};
  if (!CONCEPTOS.includes(b.concepto)) return res.status(400).json({ error: 'Elige qué fue' });
  const valor = Number(b.valor);
  if (!(valor > 0)) return res.status(400).json({ error: 'Escribe cuánto costó' });
  const uuid = UUID_RE.test(b.client_uuid || '') ? b.client_uuid : null;
  const { rows: [x] } = await pool.query(
    `INSERT INTO compras_negocio (negocio_id, fecha, concepto, detalle, valor, registrado_por, client_uuid)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (client_uuid) DO UPDATE SET detalle = compras_negocio.detalle RETURNING id`,
    [negocioId, fechaDe(b.fecha), b.concepto, texto(b.detalle, 200) || null, valor, req.usuario.id, uuid]);
  const { rows: [c] } = await pool.query(`SELECT ${COLS_COMPRA} FROM compras_negocio c WHERE c.id = $1`, [x.id]);
  res.status(201).json(c);
});

// Quitar una compra mal anotada (si ya se pagó, solo Yoni).
r.post('/compras/:ref/quitar', autenticar, async (req, res) => {
  const [col, val] = porRef(req.params.ref);
  const { rows: [c] } = await pool.query(`SELECT id, negocio_id, pagado FROM compras_negocio WHERE ${col} = $1 AND activo`, [val]);
  if (!c || !puedeVerNegocio(req.usuario, c.negocio_id)) return res.json({ ok: true });
  if (c.pagado && req.usuario.rol !== 'admin') return res.status(403).json({ error: 'Ya se pagó; solo Yoni la puede quitar' });
  await pool.query('UPDATE compras_negocio SET activo = false WHERE id = $1', [c.id]);
  res.json({ ok: true });
});

// Yoni pagó: { negocio_id, concepto } marca todo lo pendiente de ese concepto.
r.post('/compras/pagar', autenticar, requiereRol('admin'), async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  if (!CONCEPTOS.includes(req.body?.concepto)) return res.status(400).json({ error: 'Elige qué se pagó' });
  const { rowCount } = await pool.query(
    `UPDATE compras_negocio SET pagado = true, pagado_en = now()
     WHERE negocio_id = $1 AND concepto = $2 AND activo AND NOT pagado`, [negocioId, req.body.concepto]);
  res.json({ ok: true, pagadas: rowCount });
});

module.exports = r;
module.exports.menuDeHoy = menuDeHoy;
module.exports.cicloDe = cicloDe;
module.exports.textoDia = textoDia;
