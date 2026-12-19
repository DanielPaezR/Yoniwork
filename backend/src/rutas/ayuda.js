// Tutorial dentro de la app ("Cómo se usa" y los botones "?").
// Hay uno por rol (Yoni, encargados y meseros). Cada uno solo puede pedir el
// suyo; Yoni puede ver todos.
const express = require('express');
const fs = require('fs');
const path = require('path');
const { autenticar } = require('../middleware/auth');

const r = express.Router();
r.use(autenticar);

const ARCHIVOS = { yoni: 'yoni.html', enc: 'encargados.html', mesero: 'meseros.html' };
const PROPIO = { admin: 'yoni', encargado: 'enc', mesero: 'mesero' };
const cache = {};

r.get('/ayuda/:rol', (req, res) => {
  const rol = req.params.rol;
  if (!ARCHIVOS[rol]) return res.status(404).json({ error: 'No existe' });
  if (req.usuario.rol !== 'admin' && rol !== (PROPIO[req.usuario.rol] || 'enc')) return res.status(403).json({ error: 'No tienes permiso para esto' });
  if (!cache[rol]) {
    try { cache[rol] = fs.readFileSync(path.join(__dirname, '../../tutoriales', ARCHIVOS[rol]), 'utf8'); }
    catch { return res.status(404).json({ error: 'El tutorial no está disponible' }); }
  }
  // "private, no-cache": el celular lo guarda pero pregunta si cambió (responde 304 si no).
  res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-cache' });
  res.send(cache[rol]);
});

module.exports = r;
