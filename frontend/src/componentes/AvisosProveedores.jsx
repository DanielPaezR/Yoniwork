import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Truck, AlertTriangle } from 'lucide-react'
import { useDatos } from '../servicios/api'
import { PagarPedido } from './InventarioHojas'
import { pesos, pesosCorto, fechaCorta } from '../utils/formato'

// En Inicio: lo que se les debe a los proveedores y a quién toca pedirle.
export default function AvisosProveedores({ soloDeudas = false, alPagar }) {
  const [pagar, setPagar] = useState(null)
  const { datos: porPagar, recargar } = useDatos('/pedidos/por-pagar')
  const { datos: negocios } = useDatos('/negocios')
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
  const vencidos = (porPagar || []).filter(p => p.fecha_limite_pago && p.fecha_limite_pago < hoy)
  const total = (porPagar || []).reduce((a, p) => a + p.total, 0)

  return (
    <>
      {porPagar?.length > 0 && (
        <section className={`tarjeta ${vencidos.length ? 'alerta-roja' : ''}`}>
          <div className="fila-titulo">
            <h3><Truck size={15} /> Por pagar a proveedores</h3>
            <strong>{pesosCorto(total)}</strong>
          </div>
          {porPagar.slice(0, 4).map(p => (
            <button key={p.id} className="fila-negocio" onClick={() => setPagar(p)}>
              <span className="punto" style={{ background: p.color }} />
              <span className="crece">{p.proveedor}</span>
              <small className={p.fecha_limite_pago && p.fecha_limite_pago < hoy ? 'negativo' : 'tenue'}>
                {p.fecha_limite_pago ? (p.fecha_limite_pago < hoy ? 'venció ' : p.fecha_limite_pago === hoy ? 'hoy ' : '') + fechaCorta(p.fecha_limite_pago) : ''}
              </small>
              <strong>{pesos(p.total)} ›</strong>
            </button>
          ))}
          {porPagar.length > 4 && <Link to="/proveedores" className="tenue">y {porPagar.length - 4} más ›</Link>}
        </section>
      )}
      {pagar && <PagarPedido pedido={pagar} negocioId={pagar.negocio_id} esAdmin alCerrar={() => setPagar(null)} alGuardar={() => { setPagar(null); recargar(); alPagar?.() }} />}
      {!soloDeudas && (negocios || []).map(n => <TocaPedir key={n.id} negocio={n} />)}
    </>
  )
}

function TocaPedir({ negocio }) {
  const { datos } = useDatos(`/proveedores?negocio_id=${negocio.id}`)
  const toca = (datos || []).filter(p => p.toca_pedir)
  if (!toca.length) return null
  return (
    <Link to="/proveedores" className="tarjeta aviso-pedir" onClick={() => localStorage.setItem('negocio_caja', negocio.id)}>
      <AlertTriangle size={18} />
      <div className="crece">
        <strong>{negocio.nombre}: toca pedir</strong>
        <small>{toca.map(p => p.nombre).join(', ')}</small>
      </div>
    </Link>
  )
}
