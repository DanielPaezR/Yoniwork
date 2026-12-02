import { Link } from 'react-router-dom'
import { Truck, UtensilsCrossed, CalendarHeart, LogOut, ChevronRight, UserCog, Users, BellRing } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import { sesion } from '../servicios/api'

export default function Mas({ usuario }) {
  const esAdmin = usuario.rol === 'admin'
  const opciones = [
    esAdmin && { a: '/menu', icono: UtensilsCrossed, titulo: 'Menú y mesas', sub: 'Platos, precios, zonas y mesas' },
    { a: '/proveedores', icono: Truck, titulo: 'Proveedores e inventario', sub: 'Conteos, pedidos y sugerencias' },
    !esAdmin && { a: '/personal', icono: Users, titulo: 'Personal', sub: 'Turnos de la semana y pagos por turno' },
    { a: '/reservas', icono: CalendarHeart, titulo: 'Eventos y reservas', sub: 'Eventos, cover y reservas de mesas' },
    esAdmin && { a: '/barra', icono: BellRing, titulo: 'Pedidos', sub: 'Pedidos por QR, barra y cocina, llamados de mesas' },
    esAdmin && { a: '/usuarios', icono: UserCog, titulo: 'Usuarios', sub: 'Accesos de Sebastián y Laura' },
  ].filter(Boolean)
  return (
    <>
      <Cabecera titulo="Más" />
      <div className="lista-opciones">
        {opciones.map(o => (
          <Link key={o.a} to={o.a} className="opcion">
            <o.icono size={22} />
            <div><strong>{o.titulo}</strong><small>{o.sub}</small></div>
            <ChevronRight size={18} className="tenue" />
          </Link>
        ))}
        <button className="opcion peligro" onClick={() => sesion.cerrar()}>
          <LogOut size={22} />
          <div><strong>Cerrar sesión</strong><small>{usuario.nombre}</small></div>
        </button>
      </div>
    </>
  )
}
