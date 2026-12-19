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

function autenticar(req, res, next) {
  const token = (req.headers.authorization || '').split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Inicia sesión' });
  jwt.verify(token, JWT_SECRET, (err, usuario) => {
    if (err) return res.status(401).json({ error: 'La sesión expiró, vuelve a entrar' });
    req.usuario = usuario;
    if (usuario.rol === 'mesero' && !permitidoMesero(req)) {
      return res.status(403).json({ error: 'Eso lo hace el encargado' });
    }
    next();
  });
}

// Mesero: solo la caja de su negocio para tomar pedidos y manejar las mesas.
// No cobra, no abre ni cierra caja, no registra gastos, no ve finanzas,
// inventario ni personal, y no cambia el menú ni el plano. Se decide aquí,
// en el servidor, por método y ruta (lo que no está en la lista, no pasa).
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
  ['POST', /^\/api\/caja\/cuentas\/[^/]+\/(items|comanda|entregar|presencia|enviado|anular)$/],
  ['PATCH', /^\/api\/caja\/cuentas\/[^/]+$/],
  ['PUT', /^\/api\/caja\/cuentas\/[^/]+\/domicilio$/],
  ['PATCH', /^\/api\/caja\/items\/[^/]+$/],
  ['POST', /^\/api\/mesas\/\d+\/limpia$/],
  ['POST', /^\/api\/barra\/llamados\/\d+\/atender$/],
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

module.exports = { firmar, autenticar, requiereRol, puedeVerNegocio };
