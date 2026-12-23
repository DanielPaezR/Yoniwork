import { useState } from 'react'
import { X } from 'lucide-react'
import { escribir } from '../servicios/api'
import { totalDe } from '../servicios/caja'
import { aNumero, conPuntos, pesos } from '../utils/formato'

// Cierre de Yoni: cuenta el efectivo y ve si cuadra.
export default function CerrarCaja({ negocioId, estado, alCerrar, alGuardar }) {
  const r = estado.resumen
  const [contado, setContado] = useState(null)
  const [notas, setNotas] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const conPlatos = estado.cuentas.filter(c => totalDe(c) > 0)
  const diferencia = contado === null ? null : contado - r.efectivo_esperado
  const entrega = contado === null ? null : Math.max(0, contado - r.base)

  async function cerrar() {
    setError('')
    if (contado === null) return setError('Escribe cuánto efectivo hay en la caja')
    if (diferencia !== 0 && !notas.trim() && Math.abs(diferencia) > 0.5 &&
        !confirm(`La caja no cuadra por ${pesos(Math.abs(diferencia))}. ¿Cerrar de todos modos?`)) return
    setEnviando(true)
    try {
      await escribir('/caja/cerrar', { negocio_id: negocioId, turno_id: estado.turno.id, efectivo_contado: contado, notas },
        { descripcion: `Cierre de caja: contado ${pesos(contado)}` })
      alGuardar()
      alCerrar()
    } catch (e) {
      setError(e.message)
    } finally {
      setEnviando(false)
    }
  }

  // Contaron la plata para empezar el día y todavía no han vendido: era la base.
  const esBase = diferencia > 0.5 && !r.ventas_total && !r.gastos_total && !r.abonos?.total
  async function ponerBase() {
    try {
      await escribir('/caja/base', { negocio_id: negocioId, turno_id: estado.turno.id, base_inicial: contado }, { descripcion: `Base de la caja: ${pesos(contado)}` })
      alGuardar()
      alCerrar()
    } catch (e) { setError(e.message) }
  }

  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>Cerrar caja</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>

        {conPlatos.length > 0 && (
          <p className="error">Hay {conPlatos.length} cuenta(s) sin cobrar. Cóbralas o anúlalas antes de cerrar.</p>
        )}

        <div className="cuadre">
          <div><span>Base</span><span>{pesos(r.base)}</span></div>
          <div><span>Ventas en efectivo</span><span className="positivo">+{pesos(r.por_metodo.efectivo)}</span></div>
          {r.abonos?.efectivo > 0 && <div><span>Abonos de clientes en efectivo</span><span className="positivo">+{pesos(r.abonos.efectivo)}</span></div>}
          <div><span>Gastos de caja</span><span className="negativo">−{pesos(r.gastos_total)}</span></div>
          <div className="total"><span>Debería haber</span><strong>{pesos(r.efectivo_esperado)}</strong></div>
          <div className="tenue"><span>Transferencias</span><span>{pesos(r.por_metodo.transferencia)}</span></div>
          <div className="tenue"><span>Tarjeta (Bold)</span><span>{pesos(r.por_metodo.tarjeta)}</span></div>
          {r.por_metodo.fiado > 0 && <div className="tenue"><span>📒 Fiado (no entró plata)</span><span>{pesos(r.por_metodo.fiado)}</span></div>}
          <div className="tenue"><span>Total vendido</span><span>{pesos(r.ventas_total)}</span></div>
          {r.abonos?.total - r.abonos?.efectivo > 0 && <div className="tenue"><span>Abonos por transferencia o tarjeta</span><span>{pesos(r.abonos.total - r.abonos.efectivo)}</span></div>}
        </div>
        {r.propinas?.total > 0 && (
          <div className="propinas-cierre">
            <strong>💛 Propinas del turno: {pesos(r.propinas.total)}</strong>
            <small>{r.propinas.cuentas} cuenta{r.propinas.cuentas === 1 ? '' : 's'}
              {r.propinas.efectivo > 0 && <> · <b>{pesos(r.propinas.efectivo)} en efectivo</b>: van aparte para repartir, no las cuentes en la caja</>}
              {r.propinas.total - r.propinas.efectivo > 0 && <> · {pesos(r.propinas.total - r.propinas.efectivo)} por tarjeta o transferencia: se las pagas al equipo</>}
            </small>
          </div>
        )}

        <h3>¿Cuánto efectivo hay?</h3>
        <div className="monto-grande">
          <span>$</span>
          <input inputMode="numeric" placeholder="0" value={contado === null ? '' : conPuntos(contado) || '0'}
            style={{ width: `${Math.max(1, conPuntos(contado || 0).length) + 0.5}ch` }}
            onChange={e => setContado(e.target.value === '' ? null : aNumero(e.target.value))} />
        </div>

        {contado !== r.efectivo_esperado && <button className="chip" onClick={() => setContado(Math.max(0, r.efectivo_esperado))}>Está completo: {pesos(r.efectivo_esperado)}</button>}

        {esBase && (
          <div className="aviso">
            <p>Todavía no hay ventas. ¿Esos {pesos(contado)} son la base para empezar?</p>
            <button className="boton primario" onClick={ponerBase}>Sí, dejarlos como base</button>
          </div>
        )}
        {diferencia !== null && (
          <div className={`resultado-cuadre ${Math.abs(diferencia) <= 0.5 ? 'cuadra' : diferencia > 0 ? 'sobra' : 'falta'}`}>
            {Math.abs(diferencia) <= 0.5 ? '✓ La caja cuadra' : diferencia > 0 ? `Sobran ${pesos(diferencia)}` : `Faltan ${pesos(-diferencia)}`}
            <small>Se queda la base de {pesos(Math.min(r.base, contado))} · te quedan <b>{pesos(entrega)}</b></small>
          </div>
        )}

        <textarea className="campo" rows={2} placeholder="Nota (opcional)" value={notas} onChange={e => setNotas(e.target.value)} />
        {error && <p className="error">{error}</p>}
        <button className="boton primario grande" onClick={cerrar} disabled={enviando || conPlatos.length > 0}>
          {enviando ? 'Cerrando…' : 'Cerrar caja'}
        </button>
      </div>
    </div>
  )
}
