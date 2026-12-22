const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? null : 'dev-secreto-local');
if (!JWT_SECRET) throw new Error('Falta JWT_SECRET en producción');

function firmar(usuario) {
  return jwt.sign(
    { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol, negocio_id: usuario.negocio_id },
    JWT_SECRET,
    { expiresIn: '30d' } // sesión larga: es una app de celular
  );
}

// El token dura 30 días, pero el rol, el negocio y si sigue activo se
// revisan contra la base (con un caché corto): así un cambio de rol o
// quitar el acceso aplica de una vez, sin esperar a que el token venza.
const CACHE_MS = 20 * 1000;
const cacheUsuarios = new Map(); // id → { u, en }
const olvidarUsuario = id => cacheUsuarios.delete(Number(id));
async function usuarioActual(id) {
  const g = cacheUsuarios.get(id);
  if (g && Date.now() - g.en < CACHE_MS) return g.u;
  const { pool } = require('../db');
  const { rows: [u] } = await pool.query('SELECT id, nombre, rol, negocio_id, activo FROM usuarios WHERE id = $1', [id]);
  cacheUsuarios.set(id, { u: u || null, en: Date.now() });
  return u || null;
}

function autenticar(req, res, next) {
  const token = (req.headers.authorization || '').split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Inicia sesión' });
  jwt.verify(token, JWT_SECRET, async (err, usuario) => {
    if (err) return res.status(401).json({ error: 'La sesión expiró, vuelve a entrar' });
    let u;
    try { u = await usuarioActual(Number(usuario.id)); }
    catch (e) { return next(e); }
    if (!u || !u.activo) return res.status(401).json({ error: 'Ya no tienes acceso. Habla con Yoni.' });
    if (u.rol !== usuario.rol || (u.negocio_id || null) !== (usuario.negocio_id || null) || u.nombre !== usuario.nombre) {
      // Le cambiaron el rol o el negocio: vale lo de la base y se le manda un token nuevo.
      usuario = { id: u.id, nombre: u.nombre, rol: u.rol, negocio_id: u.negocio_id };
      res.set('X-Token-Nuevo', firmar(usuario));
    }
    req.usuario = usuario;
    if (usuario.rol === 'mesero' && !permitidoMesero(req)) {
      return res.status(403).json({ error: 'Eso lo hace el encargado' });
    }
    next();
  });
}

// Mesero: todo lo de su negocio que no es plata. Toma pedidos y maneja las
// mesas, Pedidos, Mi día (tareas), el menú del día y su ciclo, agotados,
// reservas, la carta y los premios de los juegos. No cobra, no abre ni cierra
// caja, no registra gastos ni anticipos, no ve finanzas, inventario, compras
// ni nómina, y no cambia precios, platos ni el plano. Se decide aquí, en el
// servidor, por método y ruta (lo que no está en la lista, no pasa).
const RUTAS_MESERO = [
  ['GET', /^\/api\/auth\/yo$/],
  ['POST', /^\/api\/auth\/clave$/],
  ['GET', /^\/api\/negocios$/],
  ['GET', /^\/api\/caja\/estado$/],
  ['GET', /^\/api\/mesas$/],
  ['GET', /^\/api\/menu$/],
  ['GET', /^\/api\/carta$/],
  ['GET', /^\/api\/barra\/resumen$/],
  ['GET', /^\/api\/ayuda\/[a-z]+$/],
  ['GET', /^\/api\/push\/(clave|estado)$/],
  ['POST', /^\/api\/push\/(suscribir|quitar|probar)$/],
  ['POST', /^\/api\/caja\/cuentas$/],
  ['POST', /^\/api\/caja\/cuentas\/[^/]+\/(items|comanda|entregar|estado-items|presencia|enviado|anular)$/],
  ['PATCH', /^\/api\/caja\/cuentas\/[^/]+$/],
  ['PUT', /^\/api\/caja\/cuentas\/[^/]+\/domicilio$/],
  ['GET', /^\/api\/caja\/barrios$/],
  ['PATCH', /^\/api\/caja\/items\/[^/]+$/],
  ['POST', /^\/api\/mesas\/\d+\/limpia$/],
  ['POST', /^\/api\/barra\/llamados\/\d+\/atender$/],
  // Pedidos: ver lo que está en preparación, marcar listo / entregado,
  // confirmar lo que piden por QR y cambiar el orden de la cocina.
  ['GET', /^\/api\/barra$/],
  ['PATCH', /^\/api\/barra\/items\/\d+$/],
  ['POST', /^\/api\/barra\/(entregar-todo|confirmar|orden)$/],
  // Menú del día (lo que hay hoy, bebidas, enlace de domicilios) y su ciclo.
  ['GET', /^\/api\/caja\/menu-dia$/],
  ['PUT', /^\/api\/caja\/menu-dia(\/bebidas|\/bebidas-fijas)?$/],
  ['POST', /^\/api\/caja\/domicilios\/enlace$/],
  ['GET', /^\/api\/menu-platos$/],
  ['PUT', /^\/api\/menu-platos\/(hoy|\d+)$/],
  ['POST', /^\/api\/menu-platos(\/\d+\/quitar)?$/],
  ['GET', /^\/api\/menu-ciclo$/],
  ['PUT', /^\/api\/menu-ciclo$/],
  ['POST', /^\/api\/menu-ciclo\/repetir$/],
  // Mi día: las tareas (las compras no).
  ['GET', /^\/api\/tareas$/],
  ['POST', /^\/api\/tareas$/],
  ['POST', /^\/api\/tareas\/rutina\/\d+$/],
  ['PATCH', /^\/api\/tareas\/[^/]+$/],
  ['POST', /^\/api\/tareas\/[^/]+\/quitar$/],
  // Agotados: la ruta solo le deja cambiar "disponible".
  ['PUT', /^\/api\/menu\/items\/\d+$/],
  // Reservas (sin eventos ni anticipos).
  ['GET', /^\/api\/(eventos|reservas)$/],
  ['POST', /^\/api\/reservas$/],
  ['PUT', /^\/api\/reservas\/\d+$/],
  ['POST', /^\/api\/reservas\/\d+\/llegada$/],
  // La carta (ver y compartir) y los premios de los juegos.
  ['GET', /^\/api\/carta$/],
  ['GET', /^\/api\/juegos\/admin$/],
  ['POST', /^\/api\/juegos\/admin\/canjear$/],
];
function permitidoMesero(req) {
  if (!req.usuario.negocio_id) return false;
  const ruta = req.originalUrl.split('?')[0];
  return RUTAS_MESERO.some(([m, re]) => m === req.method && re.test(ruta));
}

// requiereRol('admin') o requiereRol('admin', 'encargado')
const requiereRol = (...roles) => (req, res, next) =>
  roles.includes(req.usuario?.rol) ? next() : res.status(403).json({ error: 'No tienes permiso para esto' });

// Un usuario con negocio asignado solo puede tocar ese negocio.
function puedeVerNegocio(usuario, negocioId) {
  return usuario.rol === 'admin' || !usuario.negocio_id || Number(usuario.negocio_id) === Number(negocioId);
}

module.exports = { firmar, autenticar, requiereRol, puedeVerNegocio, olvidarUsuario };
