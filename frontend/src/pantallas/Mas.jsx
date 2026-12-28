import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import CambiarClave from '../componentes/CambiarClave'
import { Truck, UtensilsCrossed, CalendarHeart, LogOut, CalendarDays, ChevronRight, UserCog, Users, BellRing, Bell, GraduationCap, KeyRound, NotebookPen, ListChecks, CalendarRange, BookOpen } from 'lucide-react'
import { desactivar } from '../servicios/notificaciones'
import Cabecera from '../componentes/Cabecera'
import { sesion, useDatos } from '../servicios/api'

const GRUPOS = [
  ['Operación', ['/barra', '/reservas', '/dia', '/agenda']],
  ['Carta', ['/menu-ciclo', '/menu', '/carta']],
  ['Gente y compras', ['/personal', '/clientes', '/proveedores']],
  ['Ajustes', ['/usuarios', '/avisos', '/ayuda']],
]

export default function Mas({ usuario }) {
  const esAdmin = usuario.rol === 'admin'
  const esMesero = usuario.rol === 'mesero'
  const { datos: negocios } = useDatos('/negocios')
  const esDisco = negocios?.find(n => n.id === usuario.negocio_id)?.tipo === 'discoteca'
  const [clave, setClave] = useState(false)
  const opciones = [
    esAdmin && { a: '/agenda', icono: CalendarDays, titulo: 'Agenda', sub: 'Compromisos, pagos, listas y recordatorios' },
    esAdmin && { a: '/dia', icono: ListChecks, titulo: 'Día de los encargados', sub: 'Tareas hechas y lo que se trajo (legumbres, tienda…)' },
    !esDisco && { a: '/menu-ciclo', icono: CalendarRange, titulo: 'Menú del día', sub: 'Las sopas y los secos de cada día' },
    esMesero && { a: '/menu', icono: UtensilsCrossed, titulo: 'Agotados', sub: 'Marcar lo que se acabó y lo que volvió' },
    !esMesero && { a: '/menu', icono: UtensilsCrossed, titulo: 'Menú y mesas', sub: esAdmin ? 'Platos, precios, zonas y mesas' : esDisco ? 'Platos, precios, mesas y zonas de tu negocio' : 'Platos, precios y mesas de tu negocio' },
    { a: '/carta', icono: BookOpen, titulo: 'Carta y juegos', sub: esMesero ? 'Ver y compartir la carta, entregar premios de los juegos' : 'Ver la carta, copiar el enlace, portada y juegos para los clientes' },
    { a: '/clientes', icono: NotebookPen, titulo: 'Clientes y fiados', sub: 'Quién debe, cuánto y sus abonos' },
    { a: '/proveedores', icono: Truck, titulo: 'Proveedores e inventario', sub: 'Conteos, pedidos y sugerencias' },
    (esAdmin || esDisco) && { a: '/personal', icono: Users, titulo: 'Personal', sub: esAdmin ? 'Equipo, cronograma de turnos y nómina' : 'Turnos de la semana y pagos por turno' },
    { a: '/reservas', icono: CalendarHeart, titulo: esMesero ? 'Reservas' : 'Eventos y reservas', sub: esMesero ? 'Anotar reservas y marcar cuando llegan' : 'Eventos, cover y reservas de mesas' },
    esAdmin && { a: '/barra', icono: BellRing, titulo: 'Pedidos', sub: 'Pedidos por QR, barra y cocina, llamados de mesas' },
    { a: '/avisos', icono: Bell, titulo: 'Avisos y notificaciones', sub: 'Lo pendiente y las notificaciones de este celular' },
    { a: '/ayuda', icono: GraduationCap, titulo: 'Cómo se usa', sub: esAdmin ? 'El tutorial con todas las pantallas (el tuyo y el de los encargados)' : 'El tutorial con todas las pantallas' },
    esAdmin && { a: '/usuarios', icono: UserCog, titulo: 'Usuarios', sub: 'Accesos de los encargados y contraseñas' },
  ].filter(Boolean).filter(o => !esMesero || ['/menu-ciclo', '/menu', '/carta', '/reservas', '/ayuda'].includes(o.a))
  // Yoni tiene muchas pantallas: van por grupos. Los demás, una sola lista corta.
  const grupos = esAdmin ? GRUPOS : [[null, null]]
  return (
    <>
      <Cabecera titulo="Más" ayuda="mas" />
      <div className="lista-opciones">
        {grupos.map(([nombre, rutas]) => (
          <Fragment key={nombre || 'todo'}>
            {nombre && <h2 className="titulo-seccion">{nombre}</h2>}
            {(rutas ? rutas.map(a => opciones.find(o => o.a === a)).filter(Boolean) : opciones).map(o => (
              <Link key={o.a} to={o.a} className="opcion">
                <o.icono size={22} />
                <div><strong>{o.titulo}</strong><small>{o.sub}</small></div>
                <ChevronRight size={18} className="tenue" />
              </Link>
            ))}
          </Fragment>
        ))}
        <button className="opcion" onClick={() => setClave(true)}>
          <KeyRound size={22} />
          <div><strong>Cambiar mi contraseña</strong><small>Entras como {usuario.usuario || usuario.nombre}</small></div>
          <ChevronRight size={18} className="tenue" />
        </button>
        <button className="opcion peligro" onClick={async () => {
          // Este celular deja de recibir los avisos de esta persona.
          await Promise.race([desactivar(), new Promise(r => setTimeout(r, 2500))])
          sesion.cerrar()
        }}>
          <LogOut size={22} />
          <div><strong>Cerrar sesión</strong><small>{usuario.nombre}</small></div>
        </button>
      </div>
      {clave && <CambiarClave alCerrar={() => setClave(false)} />}
    </>
  )
}
