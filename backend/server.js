require('dotenv').config();
const express = require('express');
const cors = require('cors');
const compression = require('compression');
const path = require('path');
const fs = require('fs');
const { pool } = require('./src/db');
const { aplicarMigraciones } = require('./src/helpers/migraciones');
const { crearAdminSiFalta } = require('./src/helpers/usuarioInicial');
const { iniciarProgramador } = require('./src/helpers/programador');

const app = express();
app.set('trust proxy', 1); // Railway: la IP real del cliente viene en X-Forwarded-For
app.use(compression());
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/salud', (_req, res) => res.json({ ok: true }));
// Menú QR: público, va antes de las rutas que piden sesión.
app.use('/api/publico', require('./src/rutas/publico'));
app.use('/api/publico', require('./src/rutas/listaPublica'));
app.use('/api/publico', require('./src/rutas/cocina'));
app.use('/api/publico', require('./src/rutas/juegos').publico);
app.use('/api/juegos', require('./src/rutas/juegos').admin);
app.use('/api', require('./src/rutas/carta'));
app.use('/api/auth', require('./src/rutas/auth'));
app.use('/api', require('./src/rutas/catalogos'));
app.use('/api/finanzas', require('./src/rutas/finanzas'));
app.use('/api/caja', require('./src/rutas/caja'));
app.use('/api', require('./src/rutas/menu'));
app.use('/api', require('./src/rutas/inventario'));
app.use('/api', require('./src/rutas/personal'));
app.use('/api', require('./src/rutas/barra'));
app.use('/api', require('./src/rutas/reservas'));
app.use('/api', require('./src/rutas/inicio'));
app.use('/api', require('./src/rutas/estadisticas'));
app.use('/api', require('./src/rutas/ayuda'));
app.use('/api', require('./src/rutas/agenda'));
app.use('/api', require('./src/rutas/listas'));
app.use('/api', require('./src/rutas/dia'));
app.use('/api', require('./src/rutas/clientes'));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

// Errores no controlados (Express 5 atrapa también los de funciones async)
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Datos mal formados' });
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// Frontend compilado: todo lo que no es /api devuelve la PWA.
const dist = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  // Pantalla de cocina: página aparte y liviana (sin el resto de la app), para
  // televisores y aparatos viejos. /c/código corto, /k/enlace largo de antes.
  const cocina = path.join(dist, 'cocina.html');
  if (fs.existsSync(cocina)) app.get(['/c/:codigo', '/k/:token'], (_req, res) => res.sendFile(cocina));
  app.get('/{*ruta}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

async function iniciar() {
  await aplicarMigraciones(pool);
  await crearAdminSiFalta(pool);
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`🚀 BossUp escuchando en el puerto ${port}`));
  iniciarProgramador();
  require('./src/rutas/caja').registrarCierresPendientes()
    .then(n => n && console.log(`Cierres registrados en Finanzas: ${n}`))
    .catch(e => console.error('Cierres pendientes:', e.message));
}

iniciar().catch(e => {
  console.error('No se pudo iniciar:', e);
  process.exit(1);
});
