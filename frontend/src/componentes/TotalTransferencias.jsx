import { Smartphone, ChevronRight } from 'lucide-react'
import { useSondeo } from '../servicios/barra'
import { pesos, pesosCorto } from '../utils/formato'

// Solo para Yoni: cuánto ha entrado por transferencia al negocio, para
// compararlo contra Bancolombia o Nequi. Al tocarlo se ve día por día.
export default function TotalTransferencias({ negocioId, cuenta, alAbrir }) {
  const { datos } = useSondeo(`/caja/transferencias/total?negocio_id=${negocioId}`, 30000)
  return (
    <button className="tarjeta total-transferencias" onClick={alAbrir}>
      <span className="fila-titulo"><h3><Smartphone size={17} /> Transferencias{cuenta ? ` · ${cuenta}` : ''}</h3><ChevronRight size={18} /></span>
      <span className="tt-cifras">
        <span><small>Hoy</small><strong>{datos ? pesos(datos.hoy) : '—'}</strong><em>{datos ? `${datos.cantidad_hoy} ${datos.cantidad_hoy === 1 ? 'pago' : 'pagos'}` : ''}</em></span>
        <span><small>Esta semana</small><strong>{datos ? pesosCorto(datos.semana) : '—'}</strong></span>
        <span><small>Este mes</small><strong>{datos ? pesosCorto(datos.mes) : '—'}</strong></span>
      </span>
      {datos?.propinas_mes > 0 && <small className="tenue">El mes incluye {pesos(datos.propinas_mes)} de propinas para el equipo.</small>}
    </button>
  )
}
