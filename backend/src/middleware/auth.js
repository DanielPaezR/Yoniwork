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
    next();
  });
}

// requiereRol('admin') o requiereRol('admin', 'encargado')
const requiereRol = (...roles) => (req, res, next) =>
  roles.includes(req.usuario?.rol) ? next() : res.status(403).json({ error: 'No tienes permiso para esto' });

// Un usuario con negocio asignado solo puede tocar ese negocio.
function puedeVerNegocio(usuario, negocioId) {
  return usuario.rol === 'admin' || !usuario.negocio_id || Number(usuario.negocio_id) === Number(negocioId);
}

module.exports = { firmar, autenticar, requiereRol, puedeVerNegocio };
