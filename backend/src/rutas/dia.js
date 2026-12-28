// El día del encargado: ciclo del menú del día, tareas (las de todos los
// días y las que surgen) y las compras que paga Yoni (legumbres, la tienda
// de al lado, mercancía…), más lo que se vende y se compra afuera (café).
const express = require('express');
const { pool, transaccion } = require('../db');
const { autenticar, requiereRol, puedeVerNegocio } = require('../middleware/auth');
const { hoyColombia, masDias, diaSemana } = require('../helpers/fechas');
const { tipoDia, TIPOS_LISTA } = require('../helpers/tipoDia');

const r = express.Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const porRef = ref => (UUID_RE.test(ref) ? ['client_uuid', ref] : ['id', Number(ref) || 0]);
const texto = (v, max) => String(v ?? '').trim().slice(0, max);
// Los nombres de los platos van siempre con mayúscula al comienzo.
const nombrePlato = (v, max) => { const t = texto(v, max); return t.charAt(0).toUpperCase() + t.slice(1); };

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
const textoSecos = s => (s?.length ? `seco: ${s.join(' o ').toLowerCase()}` : '');
// Menú completo: con la sopa basta ("Sopa de guineo con su seco"); si le
// escriben otro seco, "Sopa de guineo + Pollo asado".
function deMenu(b) {
  const sopa = nombrePlato(b?.sopa, 80), seco = nombrePlato(b?.seco ?? b?.secos?.[0], 50).replace(/^[^\p{L}\d]+$/u, '');
  if (sopa && seco) return { tipo: 'menu', nombre: `${sopa} + ${seco}`, sopa, seco };
  if (sopa) return { tipo: 'menu', nombre: `${sopa} con su seco`, sopa };
  return { tipo: 'seco', nombre: seco };
}
const lineasDia = platos => platos.map(p => {
  const detalle = [p.incluye, p.tipo === 'menu' ? '' : textoSecos(p.secos)].filter(Boolean).join(' · ');
  return detalle ? `• ${p.nombre}: ${detalle}` : `• ${p.nombre}`;
}).join('\n');
// Las sopas primero y luego los secos, con su título.
function textoDia(todos, secoIncluye = '') {
  const platos = secoIncluye ? todos.map(p => (p.tipo === 'sopa' ? p : { ...p, incluye: '' })) : todos;
  const de = t => platos.filter(p => tipoDia(p.nombre, p.tipo) === t);
  return [['🍱 Menú completo', de('menu')], ['🍲 Sopas', de('sopa')], ['🍽️ Secos', de('seco')]].filter(([, l]) => l.length)
    .map(([titulo, l]) => `${titulo}\n${lineasDia(l)}`)
    .concat(secoIncluye && platos.some(p => tipoDia(p.nombre, p.tipo) !== 'sopa') ? [`🍚 El seco trae: ${secoIncluye.toLowerCase()}`] : []).join('\n\n');
}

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
  return textoHoy(negocioId);
}

// Lo que va todos los días: platos de la carta (sopa de frijoles…) y los de
// la lista marcados como fijos (carne molida…).
const fijosDia = async negocioId => [...(await pool.query(
  'SELECT nombre, fijo_dia_tipo AS tipo FROM menu_items WHERE negocio_id = $1 AND fijo_dia AND activo AND disponible ORDER BY orden, nombre', [negocioId]))
  .rows.map(x => ({ nombre: x.nombre, tipo: tipoDia(x.nombre, x.tipo) })),
...(await listaPlatos(pool, negocioId)).filter(p => p.fijo).map(({ nombre, incluye, tipo }) => ({ nombre, incluye, tipo }))]
  .filter((x, i, l) => l.findIndex(y => igualNombre(x.nombre, y.nombre)) === i);
// El menú de hoy en texto: los platos marcados y los fijos.
async function textoHoy(negocioId) {
  const { platos } = await platosHoy(pool, negocioId);
  if (!platos.length) return '';
  const fijos = (await fijosDia(negocioId)).filter(f => !platos.some(p => igualNombre(p.nombre, f.nombre)));
  return textoDia([...platos, ...fijos], await secoTrae(negocioId));
}
// Lo que trae el seco, igual para todos los menús del día.
const secoTrae = async negocioId => (await pool.query('SELECT seco_incluye FROM negocios WHERE id = $1', [negocioId])).rows[0]?.seco_incluye || '';

// ==================== lista de platos del día ====================
const igualNombre = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const listaPlatos = async (db, negocioId) => (await db.query(
  'SELECT id, nombre, incluye, sopa, secos, tipo, fijo FROM menu_platos_dia WHERE negocio_id = $1 AND activo ORDER BY lower(nombre)', [negocioId]))
  .rows.map(p => ({ ...p, tipo: tipoDia(p.nombre, p.tipo) }));

// Los platos de hoy: los que marcaron en la lista o, si no han marcado, los
// que trae el ciclo. de = 'lista' | 'ciclo' | null (hoy no hay ninguno).
// En un día del ciclo con sus sopas y secos separados (cada plato con tipo),
// los secos son los de ese día: no se suman los que la sopa trae en la lista
// (solo = true; al marcar a mano se guarda como { id, solo }).
// fijos = los de la lista que van siempre y no están ya entre los de hoy.
async function platosHoy(db, negocioId) {
  const { rows: [m] } = await db.query('SELECT platos FROM menu_dia WHERE negocio_id = $1 AND fecha = $2', [negocioId, hoyColombia()]);
  const lista = await listaPlatos(db, negocioId);
  const fijosCon = platos => lista.filter(p => p.fijo && !platos.some(x => igualNombre(x.nombre, p.nombre)));
  if (Array.isArray(m?.platos)) {
    const platos = m.platos.map(x => {
      const p = lista.find(y => y.id === Number(x?.id ?? x));
      return p && x?.solo ? { ...p, secos: [], solo: true } : p;
    }).filter(Boolean);
    return { de: 'lista', platos, lista, fijos: fijosCon(platos) };
  }
  const c = await cicloDe(db, negocioId);
  const delDia = c?.dias.find(x => x.fecha === c.hoy)?.platos || [];
  const separado = delDia.length > 0 && delDia.every(p => TIPOS_LISTA.includes(p.tipo));
  const platos = delDia
    .map(p => ({ nombre: String(p.nombre || '').trim(), incluye: String(p.incluye || '').trim(), tipo: p.tipo, sopa: p.sopa, seco: p.seco })).filter(p => p.nombre)
    .filter((p, i, l) => l.findIndex(x => igualNombre(x.nombre, p.nombre)) === i)
    .map(p => {
      const g = lista.find(x => igualNombre(x.nombre, p.nombre));
      if (p.tipo === 'menu') return { id: g?.id || null, nombre: p.nombre, incluye: p.incluye || g?.incluye || '', sopa: p.sopa, secos: p.seco ? [p.seco] : [], tipo: 'menu' };
      const tipo = tipoDia(p.nombre, p.tipo || g?.tipo), solo = separado && tipo === 'sopa';
      return { id: g?.id || null, nombre: p.nombre, incluye: p.incluye || g?.incluye || '', secos: solo ? [] : g?.secos || [], tipo, ...(solo ? { solo } : {}) };
    });
  return { de: platos.length ? 'ciclo' : null, platos, lista, fijos: fijosCon(platos) };
}

// Lo que se escribe en el ciclo queda también en la lista.
async function ciclosALista(db, negocioId, platos) {
  const porNombre = new Map();
  for (const p of platos) {
    const k = p.nombre.trim().toLowerCase();
    if (!k) continue;
    if (!porNombre.has(k)) porNombre.set(k, { nombre: p.nombre.trim(), incluyen: new Set() });
    if (TIPOS_LISTA.includes(p.tipo)) porNombre.get(k).tipo = p.tipo;
    if (p.tipo === 'menu') Object.assign(porNombre.get(k), { sopa: p.sopa, seco: p.seco || p.secos?.[0] });
    if (p.incluye) porNombre.get(k).incluyen.add(p.incluye);
  }
  for (const { nombre, incluyen, tipo, sopa, seco } of porNombre.values()) {
    await db.query(
      `INSERT INTO menu_platos_dia (negocio_id, nombre, incluye, tipo, sopa, secos) VALUES ($1, $2, $3, $4, $5, COALESCE($6::jsonb, '[]'))
       ON CONFLICT (negocio_id, lower(nombre)) WHERE activo
       DO UPDATE SET incluye = CASE WHEN EXCLUDED.incluye <> '' THEN EXCLUDED.incluye ELSE menu_platos_dia.incluye END,
         tipo = COALESCE(EXCLUDED.tipo, menu_platos_dia.tipo), sopa = COALESCE(EXCLUDED.sopa, menu_platos_dia.sopa),
         secos = COALESCE($6::jsonb, menu_platos_dia.secos)`,
      [negocioId, nombre, incluyen.size === 1 ? [...incluyen][0] : '', tipo || null, sopa || null, seco ? JSON.stringify([seco]) : null]);
  }
}

async function enTransaccion(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const x = await fn(client);
    await client.query('COMMIT');
    return x;
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}

// Deja la selección de hoy guardada (con candado: dos personas pueden estar
// marcando a la vez) y la cambia con fn(ids) → ids.
async function cambiarHoy(db, negocioId, fn) {
  await db.query('SELECT pg_advisory_xact_lock(4243, $1)', [negocioId]);
  let h = await platosHoy(db, negocioId);
  if (h.platos.some(p => !p.id)) {
    await ciclosALista(db, negocioId, h.platos);
    h = await platosHoy(db, negocioId);
  }
  await db.query(
    `INSERT INTO menu_dia (negocio_id, fecha, texto, platos) VALUES ($1, $2, '', $3)
     ON CONFLICT (negocio_id, fecha) DO UPDATE SET platos = EXCLUDED.platos, actualizado_en = now()`,
    [negocioId, hoyColombia(), JSON.stringify(fn(h.platos.map(p => p.id)).map(id => (h.platos.some(p => p.id === id && p.solo) ? { id, solo: true } : id)))]);
}

async function estadoPlatos(negocioId) {
  const h = await platosHoy(pool, negocioId);
  const c = await cicloDe(pool, negocioId);
  return {
    de: h.de, platos: h.lista, hoy: h.platos, fijos: await fijosDia(negocioId),
    ciclo_hoy: Boolean(c?.dias.find(d => d.fecha === c.hoy)?.platos.length),
  };
}

function platoDeBody(b) {
  if (b.tipo === 'menu') {
    const m = deMenu(b);
    return { nombre: m.nombre, incluye: texto(b.incluye, 200), tipo: m.tipo, sopa: m.sopa || null, fijo: typeof b.fijo === 'boolean' ? b.fijo : null, secos: m.seco ? [m.seco] : [] };
  }
  const secos = (Array.isArray(b.secos) ? b.secos : []).map(s => nombrePlato(s, 50)).filter(Boolean);
  return {
    nombre: nombrePlato(b.nombre, 80), incluye: texto(b.incluye, 200), tipo: TIPOS_LISTA.includes(b.tipo) ? b.tipo : null, fijo: typeof b.fijo === 'boolean' ? b.fijo : null,
    secos: secos.filter((s, i) => secos.findIndex(x => igualNombre(x, s)) === i).slice(0, 8),
  };
}
const REPETIDO = 'Ya hay un plato con ese nombre en la lista';

r.get('/menu-platos', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  res.set('Cache-Control', 'no-store').json(await estadoPlatos(negocioId));
});

// Marcar o quitar un plato de hoy: { id, hoy } · volver a los del ciclo: { ciclo: true }
r.put('/menu-platos/hoy', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const b = req.body || {};
  if (b.ciclo) {
    await pool.query('UPDATE menu_dia SET platos = NULL, actualizado_en = now() WHERE negocio_id = $1 AND fecha = $2', [negocioId, hoyColombia()]);
  } else {
    const { rows: [p] } = await pool.query('SELECT id FROM menu_platos_dia WHERE id = $1 AND negocio_id = $2 AND activo', [Number(b.id) || 0, negocioId]);
    if (!p) return res.status(404).json({ error: 'Ese plato ya no está en la lista' });
    await enTransaccion(db => cambiarHoy(db, negocioId, ids => [...ids.filter(x => x !== p.id), ...(b.hoy === false ? [] : [p.id])]));
  }
  res.json(await estadoPlatos(negocioId));
});

// Plato nuevo: { nombre, incluye, secos: ['Carne molida', 'Carne de res'], hoy }
r.post('/menu-platos', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const p = platoDeBody(req.body || {});
  if (!p.nombre) return res.status(400).json({ error: 'Escribe el nombre del plato' });
  try {
    await enTransaccion(async db => {
      const { rows: [n] } = await db.query(
        'INSERT INTO menu_platos_dia (negocio_id, nombre, incluye, secos, tipo, fijo, sopa) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [negocioId, p.nombre, p.incluye, JSON.stringify(p.secos), p.tipo, !!p.fijo, p.sopa || null]);
      if (req.body.hoy) await cambiarHoy(db, negocioId, ids => [...ids.filter(x => x !== n.id), n.id]);
    });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: REPETIDO });
    throw e;
  }
  res.status(201).json(await estadoPlatos(negocioId));
});

async function platoPermitido(req, res) {
  const { rows: [p] } = await pool.query('SELECT * FROM menu_platos_dia WHERE id = $1 AND activo', [Number(req.params.id) || 0]);
  if (!p || !puedeVerNegocio(req.usuario, p.negocio_id)) { res.status(404).json({ error: 'Ese plato ya no está en la lista' }); return null; }
  return p;
}

r.put('/menu-platos/:id', autenticar, async (req, res) => {
  const antes = await platoPermitido(req, res); if (!antes) return;
  const p = platoDeBody(req.body || {});
  if (!p.nombre) return res.status(400).json({ error: 'Escribe el nombre del plato' });
  try {
    await enTransaccion(async db => {
      await db.query('UPDATE menu_platos_dia SET nombre = $2, incluye = $3, secos = $4, tipo = COALESCE($5, tipo), fijo = COALESCE($6, fijo), sopa = $7 WHERE id = $1', [antes.id, p.nombre, p.incluye, JSON.stringify(p.secos), p.tipo, p.fijo, p.sopa || null]);
      const viejos = tipoDia(antes.nombre, antes.tipo) === 'sopa' ? antes.secos || [] : [], nuevos = tipoDia(p.nombre, p.tipo || antes.tipo) === 'sopa' ? p.secos : [];
      const quitados = viejos.filter(s => !nuevos.some(x => igualNombre(x, s))), puestos = nuevos.filter(s => !viejos.some(x => igualNombre(x, s)));
      // Hoy: si le cambiaron los secos a la sopa, valen los que acaban de poner.
      if (quitados.length || puestos.length) {
        await db.query(
          `UPDATE menu_dia SET platos = (SELECT COALESCE(jsonb_agg(CASE WHEN x->>'id' = $3 THEN x->'id' ELSE x END), '[]') FROM jsonb_array_elements(platos) x)
           WHERE negocio_id = $1 AND fecha = $2 AND jsonb_typeof(platos) = 'array'`, [antes.negocio_id, hoyColombia(), String(antes.id)]);
      }
      // El cambio también va a los días del ciclo que tienen este plato.
      const { rows } = await db.query(
        'SELECT d.ciclo_id, d.dia, d.platos FROM menu_ciclo_dias d JOIN menu_ciclos c ON c.id = d.ciclo_id WHERE c.negocio_id = $1 AND c.activo FOR UPDATE OF d', [antes.negocio_id]);
      for (const d of rows) {
        if (!d.platos.some(x => igualNombre(x.nombre || '', antes.nombre))) continue;
        const separado = d.platos.every(x => TIPOS_LISTA.includes(x.tipo));
        let platos = d.platos.map(x => (!igualNombre(x.nombre || '', antes.nombre) ? x
          : { ...x, nombre: p.nombre, incluye: !x.incluye || x.incluye === antes.incluye ? p.incluye : x.incluye, ...(x.tipo && p.tipo ? { tipo: p.tipo } : {}), ...(p.tipo === 'menu' ? { sopa: p.sopa, seco: p.secos[0] } : {}) }));
        // Con los secos escritos en el día, los que se le ponen o quitan a la sopa también cambian ahí.
        if (separado) {
          platos = platos.filter(x => x.tipo !== 'seco' || !quitados.some(s => igualNombre(s, x.nombre)));
          platos.push(...puestos.filter(s => !platos.some(x => igualNombre(x.nombre, s))).map(s => ({ nombre: s, incluye: '', tipo: 'seco' })));
        }
        await db.query('UPDATE menu_ciclo_dias SET platos = $3 WHERE ciclo_id = $1 AND dia = $2', [d.ciclo_id, d.dia, JSON.stringify(platos)]);
      }
    });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: REPETIDO });
    throw e;
  }
  res.json(await estadoPlatos(antes.negocio_id));
});

r.post('/menu-platos/:id/quitar', autenticar, async (req, res) => {
  const p = await platoPermitido(req, res); if (!p) return;
  await enTransaccion(async db => {
    if ((await platosHoy(db, p.negocio_id)).platos.some(x => x.id === p.id)) await cambiarHoy(db, p.negocio_id, ids => ids.filter(x => x !== p.id));
    await db.query('UPDATE menu_platos_dia SET activo = false WHERE id = $1', [p.id]);
  });
  res.json(await estadoPlatos(p.negocio_id));
});

// Lo que ve la pantalla del menú del día.
async function verMenu(negocioId) {
  const [ciclo, h] = await Promise.all([cicloDe(pool, negocioId), platosHoy(pool, negocioId)]);
  // Si marcaron los de hoy desde Pedidos, el día de hoy se ve como quedó.
  const deHoy = ciclo?.dias.find(d => d.fecha === ciclo.hoy);
  if (deHoy && h.de === 'lista') {
    const l = h.platos.map(({ nombre, incluye, tipo, sopa, secos }) => ({ nombre, incluye, tipo, ...(tipo === 'menu' ? { sopa, seco: secos[0] } : {}) }));
    for (const s of h.platos.flatMap(p => (p.tipo === 'sopa' ? p.secos : []))) {
      if (!l.some(x => igualNombre(x.nombre, s))) l.push({ nombre: s, incluye: '', tipo: 'seco' });
    }
    deHoy.platos = l;
  }
  return { hoy: hoyColombia(), ciclo, lista: h.lista, fijos: await fijosDia(negocioId), seco_incluye: await secoTrae(negocioId) };
}
r.get('/menu-ciclo', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  res.set('Cache-Control', 'no-store').json(await verMenu(negocioId));
});

const MAX_DIAS = 90;
const limpiarPlatos = l => (Array.isArray(l) ? l : [])
  .map(p => ({ incluye: texto(p?.incluye, 200), ...(p?.tipo === 'menu' ? deMenu(p) : { nombre: nombrePlato(p?.nombre, 80), ...(TIPOS_LISTA.includes(p?.tipo) ? { tipo: p.tipo } : {}) }) }))
  .filter((p, i, l2) => p.nombre && l2.findIndex(x => igualNombre(x.nombre, p.nombre)) === i).slice(0, 30);

// Cambia solo los días que llegan ({ "2026-12-24": [platos] }); los demás quedan como estaban.
async function cambiarDias(negocioId, cambios, salta) {
  const hoy = hoyColombia();
  const fechas = Object.keys(cambios);
  if (fechas.some(f => !FECHA_RE.test(f) || f < masDias(hoy, -MAX_DIAS) || f > masDias(hoy, MAX_DIAS))) return 'Esa fecha queda muy lejos';
  const porFecha = Object.fromEntries(fechas.map(f => [f, limpiarPlatos(cambios[f])]));
  return enTransaccion(async db => {
    // Uno a la vez por negocio, para que dos celulares no se pisen.
    await db.query('SELECT id FROM negocios WHERE id = $1 FOR UPDATE', [negocioId]);
    const c = await cicloDe(db, negocioId);
    const salto = typeof salta === 'boolean' ? salta : Boolean(c?.salta_domingo);
    const dias = new Map((c?.dias || []).map(d => [d.fecha, d.platos]));
    for (const f of fechas) dias.set(f, porFecha[f]);
    const cuenta = f => !(salto && diaSemana(f) === 7);
    const con = [...dias].filter(([f, p]) => p.length && cuenta(f)).map(([f]) => f).sort();
    let inicio = con[0] || hoy;
    const fin = con[con.length - 1] || inicio;
    // Días seguidos del primero al último con menú; si son muchos salen los más viejos.
    let todas = [];
    for (let f = inicio; f <= fin; f = masDias(f, 1)) if (cuenta(f)) todas.push(f);
    if (todas.length > MAX_DIAS) todas = todas.slice(-MAX_DIAS);
    inicio = todas[0] || inicio;
    let id = c?.id;
    if (id) {
      await db.query('UPDATE menu_ciclos SET inicio = $2, salta_domingo = $3, actualizado_en = now() WHERE id = $1', [id, inicio, salto]);
      await db.query('DELETE FROM menu_ciclo_dias WHERE ciclo_id = $1', [id]);
    } else {
      ({ rows: [{ id }] } = await db.query('INSERT INTO menu_ciclos (negocio_id, inicio, salta_domingo) VALUES ($1, $2, $3) RETURNING id', [negocioId, inicio, salto]));
    }
    for (const [i, f] of todas.entries()) {
      await db.query('INSERT INTO menu_ciclo_dias (ciclo_id, dia, platos) VALUES ($1, $2, $3)', [id, i + 1, JSON.stringify(dias.get(f) || [])]);
    }
    await ciclosALista(db, negocioId, Object.values(porFecha).flat());
    // Lo que guardaron aquí para hoy manda sobre lo marcado antes.
    if (porFecha[hoy]) await db.query('UPDATE menu_dia SET platos = NULL, actualizado_en = now() WHERE negocio_id = $1 AND fecha = $2', [negocioId, hoy]);
    return null;
  });
}

// { negocio_id, cambios: { fecha: [platos] }, salta_domingo? } cambia solo esos días.
// { negocio_id, inicio, salta_domingo, dias: [{ platos }] } (versión anterior) guarda todo el ciclo.
r.put('/menu-ciclo', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const b = req.body || {};
  // Lo que trae el seco: uno solo para todos los menús.
  if (typeof b.seco_incluye === 'string') {
    await pool.query('UPDATE negocios SET seco_incluye = $2 WHERE id = $1', [negocioId, texto(b.seco_incluye, 200)]);
    if (!b.cambios) return res.json(await verMenu(negocioId));
  }
  if (b.cambios && typeof b.cambios === 'object') {
    const error = await cambiarDias(negocioId, b.cambios, b.salta_domingo);
    return error ? res.status(400).json({ error }) : res.json(await verMenu(negocioId));
  }
  if (!FECHA_RE.test(b.inicio || '')) return res.status(400).json({ error: 'Elige el día en que empieza el ciclo' });
  if (!Array.isArray(b.dias) || !b.dias.length) return res.status(400).json({ error: 'Agrega al menos un día' });
  if (b.dias.length > MAX_DIAS) return res.status(400).json({ error: 'Máximo 90 días por ciclo' });
  const dias = b.dias.map(d => limpiarPlatos(d?.platos));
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
    await ciclosALista(client, negocioId, dias.flat());
    // Lo que guardaron aquí para hoy manda sobre lo marcado antes.
    if (fechasCiclo(b.inicio, dias.length, Boolean(b.salta_domingo)).includes(hoyColombia())) {
      await client.query('UPDATE menu_dia SET platos = NULL, actualizado_en = now() WHERE negocio_id = $1 AND fecha = $2', [negocioId, hoyColombia()]);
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
const NOMBRE_CONCEPTO = { legumbres: 'Legumbres', tienda: 'Tienda de al lado', mercancia: 'Mercancía', otro: 'Otras compras' };
const { SIN_ANOTAR } = require('../helpers/estadisticas');
const COLS_COMPRA = `c.id, c.client_uuid, to_char(c.fecha, 'YYYY-MM-DD') AS fecha, c.concepto, c.detalle, c.valor::float AS valor,
  c.pagado, (SELECT split_part(nombre, ' ', 1) FROM usuarios WHERE id = c.registrado_por) AS registrado_por, c.creado_en`;

r.get('/compras', autenticar, async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const fecha = fechaDe(req.query.fecha);
  const [hoy, pendiente, sinAnotar, afuera] = await Promise.all([
    pool.query(`SELECT ${COLS_COMPRA} FROM compras_negocio c WHERE c.negocio_id = $1 AND c.fecha = $2 AND c.activo ORDER BY c.id`, [negocioId, fecha]),
    pool.query(
      `SELECT concepto, SUM(valor)::float AS total, COUNT(*)::int AS n, to_char(MIN(fecha), 'YYYY-MM-DD') AS desde
       FROM compras_negocio WHERE negocio_id = $1 AND activo AND NOT pagado GROUP BY concepto ORDER BY 2 DESC`, [negocioId]),
    // Pagadas que no quedaron como gasto en Finanzas (solo le toca a Yoni).
    req.usuario.rol !== 'admin' ? { rows: [] } : pool.query(
      `SELECT c.concepto, SUM(c.valor)::float AS total, COUNT(*)::int AS n, to_char(MIN(c.fecha), 'YYYY-MM-DD') AS desde
       FROM compras_negocio c WHERE c.negocio_id = $1 AND ${SIN_ANOTAR} GROUP BY c.concepto ORDER BY 2 DESC`, [negocioId]),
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
    sin_anotar: { total: suma(sinAnotar.rows), conceptos: sinAnotar.rows },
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
  const { rows: [c] } = await pool.query(`SELECT id, negocio_id, pagado, valor::float AS valor, movimiento_id FROM compras_negocio WHERE ${col} = $1 AND activo`, [val]);
  if (!c || !puedeVerNegocio(req.usuario, c.negocio_id)) return res.json({ ok: true });
  if (c.pagado && req.usuario.rol !== 'admin') return res.status(403).json({ error: 'Ya se pagó; solo Yoni la puede quitar' });
  await transaccion(async db => {
    const { rowCount } = await db.query('UPDATE compras_negocio SET activo = false WHERE id = $1 AND activo', [c.id]);
    // Si ya era un gasto en Finanzas, se le descuenta lo que se quitó.
    if (rowCount && c.movimiento_id) {
      await db.query(
        `UPDATE movimientos SET monto = CASE WHEN monto > $2 THEN monto - $2 ELSE monto END, anulado = anulado OR monto <= $2 WHERE id = $1`,
        [c.movimiento_id, c.valor]);
    }
  });
  res.json({ ok: true });
});

// Yoni pagó: { negocio_id, concepto, cuenta_id, total } marca lo pendiente de
// ese concepto y lo deja como gasto en Finanzas. ya_anotado: el gasto ya
// estaba puesto a mano. sin_anotar: lo que se pagó antes sin quedar en Finanzas.
r.post('/compras/pagar', autenticar, requiereRol('admin'), async (req, res) => {
  const negocioId = negocioDe(req, res); if (!negocioId) return;
  const b = req.body || {};
  if (!CONCEPTOS.includes(b.concepto)) return res.status(400).json({ error: 'Elige qué se pagó' });
  const error = (estado, mensaje) => Object.assign(new Error(mensaje), { estado });
  try {
    const pagadas = await transaccion(async db => {
      const { rows } = await db.query(
        `SELECT c.id, c.valor::float AS valor, to_char(c.fecha, 'YYYY-MM-DD') AS fecha, c.pagado_en,
                to_char(c.pagado_en AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD') AS dia_pago
         FROM compras_negocio c WHERE c.negocio_id = $1 AND c.concepto = $2
           AND ${b.sin_anotar ? SIN_ANOTAR : 'c.activo AND NOT c.pagado'} ORDER BY c.fecha, c.id FOR UPDATE OF c`, [negocioId, b.concepto]);
      if (!rows.length) return 0;
      const total = rows.reduce((t, c) => t + c.valor, 0);
      if (b.total !== undefined && Math.abs(Number(b.total) - total) > 0.5) throw error(409, 'Acaban de anotar otra compra: revisa el total y vuelve a intentar');
      const ids = rows.map(c => c.id);
      if (!b.cuenta_id) {
        await db.query('UPDATE compras_negocio SET pagado = true, pagado_en = COALESCE(pagado_en, now()), ya_anotado = $2 WHERE id = ANY($1)', [ids, b.ya_anotado === true]);
        return rows.length;
      }
      const { rows: [cuenta] } = await db.query('SELECT id FROM cuentas_dinero WHERE id = $1 AND activo', [Number(b.cuenta_id) || 0]);
      if (!cuenta) throw error(400, 'Elige de qué cuenta salió la plata');
      const { rows: [cat] } = await db.query(`SELECT id FROM categorias_movimiento WHERE nombre = $1 AND tipo = 'egreso'`, [b.concepto === 'otro' ? 'Otro gasto' : 'Proveedores']);
      // Un gasto por cada día en que se pagó (hoy, si se está pagando ahora).
      const grupos = new Map();
      for (const c of rows) grupos.set(c.dia_pago || '', [...(grupos.get(c.dia_pago || '') || []), c]);
      for (const g of grupos.values()) {
        const corta = f => new Date(f + 'T12:00:00Z').toLocaleDateString('es-CO', { timeZone: 'UTC', day: 'numeric', month: 'short' });
        const [d1, d2] = [g[0].fecha, g[g.length - 1].fecha];
        const { rows: [m] } = await db.query(
          `INSERT INTO movimientos (tipo, monto, fecha, cuenta_id, negocio_id, categoria_id, descripcion, usuario_id)
           VALUES ('egreso', $1, COALESCE($2, now()), $3, $4, $5, $6, $7) RETURNING id`,
          [g.reduce((t, c) => t + c.valor, 0), g[0].pagado_en, cuenta.id, negocioId, cat?.id || null,
            `${NOMBRE_CONCEPTO[b.concepto]} (${d1 === d2 ? corta(d1) : `${corta(d1)} a ${corta(d2)}`})`, req.usuario.id]);
        await db.query('UPDATE compras_negocio SET pagado = true, pagado_en = COALESCE(pagado_en, now()), movimiento_id = $2, ya_anotado = false WHERE id = ANY($1)',
          [g.map(c => c.id), m.id]);
      }
      return rows.length;
    });
    res.json({ ok: true, pagadas });
  } catch (e) {
    if (!e.estado) throw e;
    res.status(e.estado).json({ error: e.message });
  }
});

module.exports = r;
module.exports.menuDeHoy = menuDeHoy;
module.exports.cicloDe = cicloDe;
module.exports.textoDia = textoDia;
module.exports.secoTrae = secoTrae;
module.exports.platosHoy = platosHoy;
module.exports.textoHoy = textoHoy;
