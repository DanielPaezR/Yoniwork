// Estadísticas: solo Yoni. Una sola consulta trae todo lo de la pantalla, así
// queda guardado en el celular y se puede ver sin señal.
const express = require('express');
const { pool } = require('../db');
const { autenticar, requiereRol } = require('../middleware/auth');
const { esFecha } = require('../helpers/fechas');
const { construir } = require('../helpers/estadisticas');

const r = express.Router();
const diaNegocio = () => new Date(Date.now() - 11 * 3600000).toISOString().slice(0, 10);

r.get('/estadisticas', autenticar, requiereRol('admin'), async (req, res) => {
  const { periodo, ref, negocio_id } = req.query;
  res.set('Cache-Control', 'no-store').json(await construir(pool, {
    periodo, ref: esFecha(ref) ? ref : null, negocioId: Number(negocio_id) || null, hoy: diaNegocio(),
  }));
});

// { ventas_mes, ganancia_mes }: 0 o vacío quita la meta.
r.put('/estadisticas/metas/:negocio', autenticar, requiereRol('admin'), async (req, res) => {
  const metas = {};
  for (const k of ['ventas_mes', 'ganancia_mes']) {
    const v = Math.round(Number(req.body?.[k]) || 0);
    if (v < 0 || v > 1e11) return res.status(400).json({ error: 'Meta inválida' });
    if (v) metas[k] = v;
  }
  const { rowCount } = await pool.query('UPDATE negocios SET metas = $2 WHERE id = $1', [Number(req.params.negocio) || 0, JSON.stringify(metas)]);
  if (!rowCount) return res.status(404).json({ error: 'No existe' });
  res.json(metas);
});

module.exports = r;
