import { useState } from 'react'
import { X } from 'lucide-react'
import { escribir } from '../servicios/api'
import { totalDe, yaSeEntrega, esDeAntes } from '../servicios/caja'
import { aNumero, conPuntos, pesos, diaDe } from '../utils/formato'

// Cierre del encargado: no ve cuánto se vendió ni por dónde entró; solo
// cuánto efectivo le entrega a Yoni. Si entrega otro valor, Yoni ve la diferencia.
export default function EntregarCaja({ negocioId, estado, alCerrar, alGuardar }) {
  const r = estado.resumen
  const debe = Math.max(0, r.a_entregar)
  const [otro, setOtro] = useState(false)
  const [valor, setValor] = useState(null)
  const [notas, setNotas] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const sinCobrar = estado.cuentas.filter(c => totalDe(c) > 0).length
  const entrega = otro ? valor : debe
  // Si quedó abierta de otro día, la plata ya se la debieron entregar.
  const deAntes = esDeAntes(estado.turno)

  async function cerrar() {
    setError('')
    if (entrega === null) return setError('Escribe cuánto entregas')
    if (entrega !== debe && !notas.trim()) return setError('Cuéntale a Yoni en la nota por qué entregas otro valor')
    if (!confirm(deAntes ? `¿Cerrar la caja del ${diaDe(estado.turno.abierto_en)} con ${pesos(entrega)} para Yoni?` : `¿Cerrar la caja y entregar ${pesos(entrega)} en efectivo?`)) return
    setEnviando(true)
    try {
      await escribir('/caja/cerrar', { negocio_id: negocioId, turno_id: estado.turno.id, efectivo_entregado: entrega, notas },
        { descripcion: `Cierre de caja: entrega ${pesos(entrega)}` })
      alGuardar()
      alCerrar()
    } catch (e) {
      setError(e.message)
    } finally {
      setEnviando(false)
    }
  }

  const falta = !yaSeEntrega(estado.turno) ? 'Desde las 5 de la tarde te aparece aquí cuánto le entregas a Yoni en efectivo.'
    : r.a_entregar == null ? 'Necesitas señal para saber cuánto entregas. Conéctate un momento y vuelve a abrir esta ventana.' : null
  if (falta) return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>Cerrar caja</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <p className="aviso entrega-espera">{falta}</p>
        <button className="boton grande" onClick={alCerrar}>Entendido</button>
      </div>
    </div>
  )

  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>Cerrar caja</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        {sinCobrar > 0 && <p className="error">Hay {sinCobrar} cuenta(s) sin cobrar. Cóbralas o anúlalas antes de cerrar.</p>}

        <div className="total-cobro entrega-caja">
          <small>{deAntes ? `Lo del ${diaDe(estado.turno.abierto_en)} para Yoni, en efectivo` : 'Entrégale a Yoni en efectivo'}</small>
          <strong>{pesos(debe)}</strong>
          <small className="tenue">{r.a_entregar >= 0
            ? <>{deAntes ? 'En la caja debe estar' : 'Deja en la caja'} la base de <b>{pesos(r.base)}</b></>
            : <>Los gastos se pagaron con parte de la base: en la caja quedan <b>{pesos(r.base + r.a_entregar)}</b></>}</small>
        </div>
        {r.propinas?.efectivo > 0 && (
          <div className="propinas-cierre">
            <strong>💛 Propinas en efectivo: {pesos(r.propinas.efectivo)}</strong>
            <small>Van aparte, para repartir en el equipo. No las metas en lo que entregas.</small>
          </div>
        )}

        {otro ? (
          <>
            <h3>¿Cuánto entregas?</h3>
            <div className="monto-grande">
              <span>$</span>
              <input inputMode="numeric" placeholder="0" aria-label="Cuánto entregas" value={valor === null ? '' : conPuntos(valor) || '0'}
                style={{ width: `${Math.max(1, conPuntos(valor || 0).length) + 0.5}ch` }}
                onChange={e => setValor(e.target.value === '' ? null : aNumero(e.target.value))} />
            </div>
            <button className="chip" onClick={() => { setOtro(false); setValor(null) }}>Entrego {pesos(debe)} completos</button>
          </>
        ) : <button className="chip" onClick={() => setOtro(true)}>No tengo ese valor exacto</button>}

        <textarea className="campo" rows={2} placeholder={otro ? 'Cuéntale a Yoni qué pasó' : 'Notas para Yoni (opcional)'} value={notas} onChange={e => setNotas(e.target.value)} />
        {error && <p className="error">{error}</p>}
        <button className="boton primario grande" onClick={cerrar} disabled={enviando || sinCobrar > 0}>
          {enviando ? 'Cerrando…' : `Cerrar y entregar ${pesos(entrega || 0)}`}
        </button>
      </div>
    </div>
  )
}
