import { Link } from 'react-router-dom'
import { Users } from 'lucide-react'
import { useDatos } from '../servicios/api'
import { pesos, pesosCorto, fechaCorta } from '../utils/formato'

// En Inicio: pagos de personal vencidos, de hoy y de los próximos 3 días.
export default function AvisosNomina() {
  const { datos } = useDatos('/nomina')
  const lista = (datos?.lista || []).filter(x => ['vencido', 'hoy', 'pendiente'].includes(x.estado) || (x.estado === 'proximo' && x.dias <= 3))
  if (!lista.length) return null
  const total = lista.reduce((a, x) => a + x.monto, 0)
  const vencidos = lista.some(x => x.estado === 'vencido')
  return (
    <Link to={"/personal?ver=nomina"} className={`tarjeta ${vencidos ? 'alerta-roja' : ''}`} style={{ display: 'block' }}>
      <div className="fila-titulo">
        <h3><Users size={15} /> Pagos de personal</h3>
        <strong>{pesosCorto(total)}</strong>
      </div>
      {lista.slice(0, 5).map(x => (
        <div key={`${x.empleado_id}-${x.negocio_id}`} className="fila-negocio">
          <span className="punto" style={{ background: x.color }} />
          <span className="crece">{x.nombre} <small className="tenue">· {x.negocio}</small></span>
          <small className={x.estado === 'vencido' ? 'negativo' : 'tenue'}>
            {x.estado === 'vencido' ? `venció ${fechaCorta(x.fecha_pago)}` : x.estado === 'hoy' ? 'hoy'
              : x.estado === 'pendiente' ? `${x.turnos} turno${x.turnos === 1 ? '' : 's'}` : fechaCorta(x.fecha_pago)}
          </small>
          <strong>{pesos(x.monto)}</strong>
        </div>
      ))}
      {lista.length > 5 && <small className="tenue">y {lista.length - 5} más</small>}
    </Link>
  )
}
