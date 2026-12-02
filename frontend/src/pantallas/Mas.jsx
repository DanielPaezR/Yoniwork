import { Link } from 'react-router-dom'
import { Truck, UtensilsCrossed, CalendarHeart, LogOut, ChevronRight } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import { sesion } from '../servicios/api'

export default function Mas({ usuario }) {
  const opciones = [
    { a: '/proveedores', icono: Truck, titulo: 'Proveedores e inventario', sub: 'Conteos, pedidos y sugerencias' },
    { a: '/menu', icono: UtensilsCrossed, titulo: 'Menú y mesas', sub: 'Platos, precios y QR por mesa' },
    { a: '/reservas', icono: CalendarHeart, titulo: 'Eventos y reservas', sub: 'Discoteca' },
  ]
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
