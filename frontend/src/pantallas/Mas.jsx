import { Link } from 'react-router-dom'
import { Truck, UtensilsCrossed, CalendarHeart, LogOut, ChevronRight, UserCog, Users, BellRing, Bell, GraduationCap } from 'lucide-react'
import { desactivar } from '../servicios/notificaciones'
import Cabecera from '../componentes/Cabecera'
import { sesion } from '../servicios/api'

export default function Mas({ usuario }) {
  const esAdmin = usuario.rol === 'admin'
  const opciones = [
    esAdmin && { a: '/menu', icono: UtensilsCrossed, titulo: 'Menú y mesas', sub: 'Platos, precios, zonas y mesas' },
    { a: '/proveedores', icono: Truck, titulo: 'Proveedores e inventario', sub: 'Conteos, pedidos y sugerencias' },
    { a: '/personal', icono: Users, titulo: 'Personal', sub: esAdmin ? 'Equipo, cronograma de turnos y nómina' : 'Turnos de la semana y pagos por turno' },
    { a: '/reservas', icono: CalendarHeart, titulo: 'Eventos y reservas', sub: 'Eventos, cover y reservas de mesas' },
    esAdmin && { a: '/barra', icono: BellRing, titulo: 'Pedidos', sub: 'Pedidos por QR, barra y cocina, llamados de mesas' },
    { a: '/avisos', icono: Bell, titulo: 'Avisos y notificaciones', sub: 'Lo pendiente y las notificaciones de este celular' },
    { a: '/ayuda', icono: GraduationCap, titulo: 'Cómo se usa', sub: esAdmin ? 'El tutorial con todas las pantallas (el tuyo y el de los encargados)' : 'El tutorial con todas las pantallas' },
    esAdmin && { a: '/usuarios', icono: UserCog, titulo: 'Usuarios', sub: 'Accesos de Sebastián y Laura' },
  ].filter(Boolean)
  return (
    <>
      <Cabecera titulo="Más" ayuda="mas" />
      <div className="lista-opciones">
        {opciones.map(o => (
          <Link key={o.a} to={o.a} className="opcion">
            <o.icono size={22} />
            <div><strong>{o.titulo}</strong><small>{o.sub}</small></div>
            <ChevronRight size={18} className="tenue" />
          </Link>
        ))}
        <button className="opcion peligro" onClick={async () => {
          // Este celular deja de recibir los avisos de esta persona.
          await Promise.race([desactivar(), new Promise(r => setTimeout(r, 2500))])
          sesion.cerrar()
        }}>
          <LogOut size={22} />
          <div><strong>Cerrar sesión</strong><small>{usuario.nombre}</small></div>
        </button>
      </div>
    </>
  )
}
