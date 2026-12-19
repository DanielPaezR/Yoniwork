// Zona de juegos de la carta (traída del ERP de inventarios). Se entra con el
// enlace fijo de la carta del negocio (negocios.carta_token): puntajes,
// podio, campeones de la semana, premio y salas para jugar entre celulares.
const express = require('express');
const { pool } = require('../db');
const juegos = require('../helpers/juegos');
const salas = require('../helpers/salas');
const { autenticar, puedeVerNegocio } = require('../middleware/auth');

// ---------- públicas (/api/publico) ----------
const publico = express.Router();

async function negocioDeCarta(token) {
  if (typeof token !== 'string' || !/^[0-9a-z]{8,40}$/i.test(token)) return null;
  const { rows: [n] } = await pool.query(
    'SELECT id, nombre, juegos_activos FROM negocios WHERE carta_token = $1 AND activo', [token]);
  return n || null;
}
// Pone req.negocio o responde 404.
const conNegocio = (soloActivos) => async (req, res, next) => {
  const n = await negocioDeCarta(req.params.token);
  if (!n) return res.status(404).json({ error: 'Este enlace no corresponde a ningún negocio' });
  if (soloActivos && n.juegos_activos === false) return res.status(404).json({ error: 'Los juegos no están disponibles en este negocio' });
  req.negocio = n;
  next();
};

publico.get('/menu/:token', conNegocio(false), (req, res) => {
  res.json({ modulo: { nombre_publico: req.negocio.nombre, juegos_activos: req.negocio.juegos_activos !== false } });
});

publico.get('/menu/:token/juegos/podio', conNegocio(false), async (req, res) => {
  res.json(await juegos.podio(pool, req.negocio.id, String(req.query.juego || ''), req.query.periodo === 'semana' ? 'semana' : 'siempre'));
});
publico.get('/menu/:token/juegos/campeones', conNegocio(false), async (req, res) => {
  res.json(await juegos.campeones(pool, req.negocio.id));
});
publico.post('/menu/:token/juegos/puntajes', conNegocio(true), async (req, res) => {
  const r = await juegos.guardarPuntaje(pool, req.negocio.id, req.ip, req.body || {});
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.status(201).json(r.datos);
});
publico.post('/menu/:token/juegos/mis-premios', conNegocio(false), async (req, res) => {
  const codigos = (Array.isArray(req.body?.codigos) ? req.body.codigos : [])
    .map(c => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '')).filter(c => c.length >= 4).slice(0, 200);
  res.json(await juegos.misPremios(pool, req.negocio.id, codigos));
});

const sala = (accion) => [conNegocio(true), async (req, res) => {
  const r = await accion(req);
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.status(r.status).json(r.datos);
}];
publico.post('/menu/:token/salas', ...sala(req => salas.crearSala(pool, req.negocio.id, req.ip, req.body || {})));
publico.post('/menu/:token/salas/:codigo/unirse', ...sala(req => salas.unirse(pool, req.negocio.id, req.params.codigo, req.body || {})));
publico.get('/menu/:token/salas/:codigo', ...sala(req => salas.consultar(pool, req.negocio.id, req.params.codigo, String(req.query.token || ''))));
publico.post('/menu/:token/salas/:codigo/jugar', ...sala(req => salas.jugar(pool, req.negocio.id, req.params.codigo, req.body?.token, req.body?.casilla)));
publico.post('/menu/:token/salas/:codigo/revancha', ...sala(req => salas.revancha(pool, req.negocio.id, req.params.codigo, req.body?.token)));

// ---------- administración (/api/juegos) ----------
// Premio y moderación: Yoni o el encargado de ese negocio. Ver y entregar
// un premio (canjear): cualquiera del negocio.
const admin = express.Router();
admin.use(autenticar);
function negocio(req, res, soloEncargado = true) {
  const id = Number(req.query.negocio_id || req.body?.negocio_id || req.usuario.negocio_id);
  const u = req.usuario;
  if (!id) { res.status(400).json({ error: 'Elige el negocio' }); return null; }
  const ok = soloEncargado
    ? u.rol === 'admin' || (u.rol === 'encargado' && Number(u.negocio_id) === id)
    : puedeVerNegocio(u, id);
  if (!ok) { res.status(403).json({ error: 'No tienes permiso para esto' }); return null; }
  return id;
}

admin.get('/admin', async (req, res) => {
  const id = negocio(req, res, false); if (!id) return; // verlo: cualquiera del negocio (el mesero entrega premios)
  const [premio, recientes, ganadores, { rows: [n] }] = await Promise.all([
    juegos.leerPremio(pool, id), juegos.puntajesRecientes(pool, id), juegos.ganadores(pool, id),
    pool.query('SELECT premio_juegos, juegos_activos FROM negocios WHERE id = $1', [id]),
  ]);
  res.json({ premio: { ...premio, activo: n?.premio_juegos?.activo === true }, juegos_activos: n?.juegos_activos !== false, recientes, ganadores });
});

admin.put('/admin/activos', async (req, res) => {
  const id = negocio(req, res); if (!id) return;
  await pool.query('UPDATE negocios SET juegos_activos = $1 WHERE id = $2', [req.body?.activos !== false, id]);
  res.json({ juegos_activos: req.body?.activos !== false });
});

admin.put('/admin/premio', async (req, res) => {
  const id = negocio(req, res); if (!id) return;
  const descripcion = String(req.body?.descripcion || '').trim().slice(0, 120);
  const activo = req.body?.activo === true;
  if (activo && !descripcion) return res.status(400).json({ error: 'Escribe cuál es el premio' });
  await pool.query('UPDATE negocios SET premio_juegos = $1 WHERE id = $2', [JSON.stringify({ activo, descripcion }), id]);
  res.json({ activo, descripcion });
});

admin.put('/admin/puntajes/:id', async (req, res) => {
  const id = negocio(req, res); if (!id) return;
  const oculto = req.body?.oculto !== false;
  const { rows: [fila] } = await pool.query('SELECT id, nombre FROM juego_puntajes WHERE id = $1 AND negocio_id = $2', [Number(req.params.id) || 0, id]);
  if (!fila) return res.status(404).json({ error: 'Puntaje no encontrado' });
  const { rowCount } = req.body?.todos_del_nombre
    ? await pool.query('UPDATE juego_puntajes SET oculto = $1 WHERE negocio_id = $2 AND lower(nombre) = lower($3)', [oculto, id, fila.nombre])
    : await pool.query('UPDATE juego_puntajes SET oculto = $1 WHERE id = $2', [oculto, fila.id]);
  res.json({ ok: true, afectados: rowCount });
});

admin.post('/admin/canjear', async (req, res) => {
  const id = negocio(req, res, false); if (!id) return;
  const r = await juegos.canjear(pool, id, req.body?.codigo);
  if (r.error) return res.status(r.status).json({ error: r.error });
  res.json(r.datos);
});

module.exports = { publico, admin };
