import { useMemo, useState } from 'react'
import { X, Banknote, CreditCard, Smartphone } from 'lucide-react'
import { useDatos, escribir } from '../servicios/api'
import { refCuenta } from '../servicios/caja'
import { pesos, aNumero, conPuntos } from '../utils/formato'

const METODOS = [
  { id: 'efectivo', nombre: 'Efectivo', icono: Banknote },
  { id: 'transferencia', nombre: 'Transferencia', icono: Smartphone },
  { id: 'tarjeta', nombre: 'Tarjeta (Bold)', icono: CreditCard },
]

// Cobro de una cuenta: un solo método con un toque, o dividido entre
// varios. En efectivo calcula las vueltas; en transferencia hay que decir
// a qué cuenta llegó (por defecto, la del negocio).
export default function Cobrar({ negocioId, cuenta, titulo, total, anticipo = 0, alCerrar, alCobrar }) {
  const { datos: cuentas } = useDatos('/cuentas')
  const transferibles = useMemo(() => (cuentas || []).filter(c => c.tipo === 'nequi' || c.tipo === 'banco'), [cuentas])
  const cuentaNegocio = transferibles.find(c => c.negocio_id === negocioId)?.id || transferibles[0]?.id || null

  const [descuento, setDescuento] = useState(0)
  const [montos, setMontos] = useState({ efectivo: 0, transferencia: 0, tarjeta: 0 })
  const [destino, setDestino] = useState(null)
  const [recibido, setRecibido] = useState(0)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  // El anticipo de la reserva ya se pagó: se descuenta.
  const aPagar = Math.max(0, total - descuento - anticipo)
  const suma = montos.efectivo + montos.transferencia + montos.tarjeta
  const falta = aPagar - suma
  const destinoFinal = destino || cuentaNegocio
  const vueltas = recibido > 0 ? recibido - montos.efectivo : 0

  // Tocar un método le asigna todo lo que falta (o todo, si es el único).
  function todoEn(metodo) {
    setMontos(m => {
      const otros = suma - m[metodo]
      return { ...m, [metodo]: Math.max(0, aPagar - otros) }
    })
  }

  async function cobrar() {
    setError('')
    if (Math.abs(falta) > 0.5) return setError(falta > 0 ? `Faltan ${pesos(falta)}` : `Sobran ${pesos(-falta)}`)
    if (montos.transferencia > 0 && !destinoFinal) return setError('Elige a qué cuenta llegó la transferencia')
    const pagos = METODOS.filter(m => montos[m.id] > 0).map(m => ({
      metodo: m.id, monto: montos[m.id], cuenta_dinero_id: m.id === 'transferencia' ? destinoFinal : null,
    }))
    setEnviando(true)
    try {
      await escribir(`/caja/cuentas/${refCuenta(cuenta)}/pagar`, { pagos, descuento, fecha: new Date().toISOString() },
        { descripcion: `Cobro ${titulo} ${pesos(aPagar)}` })
      alCobrar()
    } catch (e) {
      setError(e.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>Cobrar {titulo}</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>

        <div className="total-cobro">
          <small>Total a pagar</small>
          <strong>{pesos(aPagar)}</strong>
          {(descuento > 0 || anticipo > 0) && (
            <small className="tenue">
              ({pesos(total)}{descuento > 0 ? ` − descuento ${pesos(descuento)}` : ''}{anticipo > 0 ? ` − anticipo ${pesos(anticipo)}` : ''})
            </small>
          )}
        </div>

        <h3>¿Cómo pagan?</h3>
        {METODOS.map(m => (
          <div key={m.id} className={`linea-pago ${montos[m.id] > 0 ? 'activa' : ''}`}>
            <button className="metodo" onClick={() => todoEn(m.id)}>
              <m.icono size={18} /> {m.nombre}
            </button>
            <input inputMode="numeric" placeholder="0" value={conPuntos(montos[m.id])}
              onChange={e => setMontos(x => ({ ...x, [m.id]: aNumero(e.target.value) }))} />
          </div>
        ))}

        {montos.transferencia > 0 && (
          <>
            <h3>La transferencia llegó a</h3>
            <div className="chips">
              {transferibles.map(c => (
                <button key={c.id} className={`chip cuenta ${destinoFinal === c.id ? 'activo' : ''}`} style={{ '--color': c.color }}
                  onClick={() => setDestino(c.id)}>{c.nombre}</button>
              ))}
            </div>
          </>
        )}

        {montos.efectivo > 0 && (
          <div className="vueltas">
            <label>Le pagaron con
              <input inputMode="numeric" placeholder="opcional" value={conPuntos(recibido)} onChange={e => setRecibido(aNumero(e.target.value))} />
            </label>
            {recibido > 0 && (vueltas >= 0
              ? <p>Vueltas: <strong className="positivo">{pesos(vueltas)}</strong></p>
              : <p className="negativo">Faltan {pesos(-vueltas)}</p>)}
          </div>
        )}

        <details className="descuento">
          <summary>Descuento</summary>
          <input className="campo" inputMode="numeric" placeholder="0" value={conPuntos(descuento)}
            onChange={e => setDescuento(Math.min(total, aNumero(e.target.value)))} />
        </details>

        {suma > 0 && Math.abs(falta) > 0.5 && (
          <p className={falta > 0 ? 'aviso' : 'error'}>{falta > 0 ? `Faltan ${pesos(falta)}` : `Sobran ${pesos(-falta)}`}</p>
        )}
        {error && <p className="error">{error}</p>}
        <button className="boton exito grande" onClick={cobrar} disabled={enviando || Math.abs(falta) > 0.5}>
          {enviando ? 'Cobrando…' : `Cobrar ${pesos(aPagar)}`}
        </button>
      </div>
    </div>
  )
}
