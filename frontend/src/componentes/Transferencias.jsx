import { useState } from 'react'
import { X } from 'lucide-react'
import { useDatos, pedir, escribir } from '../servicios/api'
import { pesos, fechaHora } from '../utils/formato'
import BotonesFoto from './BotonesFoto'

const clave = t => (t.abono ? 'a' : 'c') + t.id

// Transferencias cobradas con la foto de su comprobante, para revisarlas
// contra Bancolombia o Nequi. Con turnoId, solo las de ese cierre.
export default function Transferencias({ negocioId, turnoId = null }) {
  const { datos, error, recargar } = useDatos(`/caja/transferencias?negocio_id=${negocioId}${turnoId ? `&turno_id=${turnoId}` : ''}`)
  const [foto, setFoto] = useState(null)
  const [agregando, setAgregando] = useState(null)

  async function ver(id) {
    setFoto('cargando')
    try { setFoto((await pedir('GET', `/caja/comprobantes/${id}`)).imagen) }
    catch (e) { setFoto(null); alert(e.message === 'Sin conexión' ? 'Necesitas señal para ver la foto.' : e.message) }
  }
  async function subir(t, imagen) {
    const r = await escribir(t.abono ? `/clientes/abonos/${t.id}/comprobante` : `/caja/cuentas/${t.id}/comprobante`, { imagen }, { descripcion: `Comprobante ${t.donde}` })
    setAgregando(null)
    if (r.pendiente) alert('Sin señal: la foto se sube sola cuando vuelva.')
    recargar()
  }

  if (!datos) return <p className="tenue">{error || 'Cargando…'}</p>
  if (!datos.length) return <p className="tenue">Todavía no hay transferencias.</p>
  return (
    <>
      {datos.map(t => (
        <div key={clave(t)} className="transferencia">
          <div className="fila-negocio">
            <div className="crece"><strong>{t.domicilio ? '🛵 ' : ''}{t.donde}</strong><small className="tenue">{fechaHora(t.cerrada_en)}</small></div>
            <strong>{pesos(t.monto)}</strong>
          </div>
          <div className="chips">
            {t.fotos.map((f, i) => <button key={f} className="chip mini" onClick={() => ver(f)}>📷 Ver foto{t.fotos.length > 1 ? ` ${i + 1}` : ''}</button>)}
            {t.fotos.length === 0 && <small className="tenue">Sin foto</small>}
            {t.fotos.length < 10 && agregando !== clave(t) && <button className="chip mini" onClick={() => setAgregando(clave(t))}>+ Agregar</button>}
          </div>
          {agregando === clave(t) && <BotonesFoto alTener={f => subir(t, f)} />}
        </div>
      ))}
      {foto && (
        <div className="foto-grande" onClick={e => { e.stopPropagation(); setFoto(null) }}>
          {foto === 'cargando' ? <p>Cargando…</p> : <img src={foto} alt="Comprobante" />}
          <button className="icono" aria-label="Cerrar foto"><X size={24} /></button>
        </div>
      )}
    </>
  )
}
