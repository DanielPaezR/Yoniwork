// Tutorial dentro de la app ("Cómo se usa" y los botones "?").
// Hay uno para Yoni y otro para los encargados; un encargado solo puede
// pedir el suyo, para que no vea las pantallas del jefe.
const express = require('express');
const fs = require('fs');
const path = require('path');
const { autenticar } = require('../middleware/auth');

const r = express.Router();
r.use(autenticar);

const ARCHIVOS = { yoni: 'yoni.html', enc: 'encargados.html' };
const cache = {};

r.get('/ayuda/:rol', (req, res) => {
  const rol = req.params.rol;
  if (!ARCHIVOS[rol]) return res.status(404).json({ error: 'No existe' });
  if (rol === 'yoni' && req.usuario.rol !== 'admin') return res.status(403).json({ error: 'No tienes permiso para esto' });
  if (!cache[rol]) {
    try { cache[rol] = fs.readFileSync(path.join(__dirname, '../../tutoriales', ARCHIVOS[rol]), 'utf8'); }
    catch { return res.status(404).json({ error: 'El tutorial no está disponible' }); }
  }
  // "private, no-cache": el celular lo guarda pero pregunta si cambió (responde 304 si no).
  res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-cache' });
  res.send(cache[rol]);
});

module.exports = r;
