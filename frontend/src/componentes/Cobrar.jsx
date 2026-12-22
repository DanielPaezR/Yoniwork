import { useState } from 'react'
import { X, Banknote, CreditCard, Smartphone, HeartHandshake, NotebookPen } from 'lucide-react'
import { useDatos, escribir, sesion } from '../servicios/api'
import ElegirCliente from './ElegirCliente'
import BotonesFoto from './BotonesFoto'
import { DetalleCuenta } from './DetalleCuenta'
import { refCuenta } from '../servicios/caja'
import { pesos, aNumero, conPuntos } from '../utils/formato'

const METODOS = [
  { id: 'efectivo', nombre: 'Efectivo', icono: Banknote },
  { id: 'transferencia', nombre: 'Transferencia', icono: Smartphone },
  { id: 'tarjeta', nombre: 'Tarjeta (Bold)', icono: CreditCard },
]
// Fiado: queda en la cuenta del cliente (el servicio sí se paga hoy).
const COBRO = [...METODOS, { id: 'fiado', nombre: 'Fiado', icono: NotebookPen }]

// Cobro de una cuenta: un solo método con un toque, o dividido entre
// varios. En efectivo calcula las vueltas; en transferencia se le puede tomar
// foto al comprobante. A qué cuenta entra lo decide el negocio (Bancolombia
// el restaurante, Nequi la discoteca): no se escoge.
export default function Cobrar({ negocioId, cuenta, titulo, total, anticipo = 0, alCerrar, alCobrar }) {
  const { datos: cuentas } = useDatos('/cuentas')
  const destino = (cuentas || []).find(c => c.negocio_id === negocioId && (c.tipo === 'nequi' || c.tipo === 'banco'))

  const [descuento, setDescuento] = useState(0)
  const [montos, setMontos] = useState({ efectivo: 0, transferencia: 0, tarjeta: 0, fiado: 0 })
  const [cliente, setCliente] = useState(null)
  const [fotos, setFotos] = useState([])
  const [recibido, setRecibido] = useState(0)
  // Propina: null (no dejaron), 'servicio' (5 %), 'valor' (lo que dejaron) o 'devuelta'.
  const [modoPropina, setModoPropina] = useState(null)
  const [valorPropina, setValorPropina] = useState(0)
  const [propinaMetodo, setPropinaMetodo] = useState(null)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  // El anticipo de la reserva ya se pagó: se descuenta.
  const aPagar = Math.max(0, total - descuento - anticipo)
  const suma = montos.efectivo + montos.transferencia + montos.tarjeta + montos.fiado
  const falta = aPagar - suma
  // Servicio: se le pregunta a la mesa al cobrar; si dice que sí, es el 5 %
  // de lo consumido (redondeado a $100) y va para el equipo como propina.
  const servicio = Math.round((total - descuento) * 0.05 / 100) * 100
  const devuelta = montos.efectivo > 0 ? Math.max(0, recibido - montos.efectivo) : 0
  const propina = { servicio, valor: valorPropina, devuelta }[modoPropina] || 0
  const principal = METODOS.reduce((a, m) => (montos[m.id] > (montos[a] || 0) ? m.id : a), 'efectivo')
  const metodoPropina = modoPropina === 'devuelta' ? 'efectivo' : propinaMetodo || principal
  const vueltas = recibido > 0 ? recibido - montos.efectivo - (metodoPropina === 'efectivo' ? propina : 0) : 0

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
    if (montos.fiado > 0 && !cliente) return setError('Elige a quién se le fía')
    if (propina > total / 2 && modoPropina === 'valor' && !confirm(`¿Seguro que dejaron ${pesos(propina)} de propina? La cuenta es de ${pesos(total)}.`)) return
    const pagos = COBRO.filter(m => montos[m.id] > 0).map(m => ({
      metodo: m.id, monto: montos[m.id],
    }))
    setEnviando(true)
    try {
      await escribir(`/caja/cuentas/${refCuenta(cuenta)}/pagar`, {
        pagos, descuento, ...(montos.fiado > 0 ? { cliente } : {}), fecha: new Date().toISOString(),
        propina: propina > 0 ? { monto: propina, metodo: metodoPropina } : null,
      }, { descripcion: `Cobro ${titulo} ${pesos(aPagar)}${montos.fiado > 0 ? ` (fiado ${pesos(montos.fiado)} a ${cliente.nombre})` : ''}${propina > 0 ? ` + propina ${pesos(propina)}` : ''}` })
      if (montos.transferencia > 0 || (propina > 0 && metodoPropina === 'transferencia')) {
        try {
          for (const imagen of fotos) await escribir(`/caja/cuentas/${refCuenta(cuenta)}/comprobante`, { imagen }, { descripcion: `Comprobante ${titulo}` })
        } catch (e) { alert(`La cuenta quedó cobrada, pero la foto no se guardó: ${e.message}\n\n${sesion.usuario()?.rol === 'admin' ? 'Puedes subirla en Caja → Transferencias.' : 'Mándasela a Yoni por WhatsApp.'}`) }
      }
      alCobrar()
    } catch (e) {
      setError(e.message)
    } finally {
      setEnviando(false)
    }
  }

  const comprobante = (
    <div className="comprobante">
      <p>{destino ? <>Entra a <b>{destino.nombre}</b></> : 'Transferencia'} <small className="tenue">· foto del comprobante (opcional)</small></p>
      {fotos.length > 0 && (
        <div className="comprobante-fotos">
          {fotos.map((f, i) => (
            <span key={i}><img src={f} alt={`Comprobante ${i + 1}`} />
              <button onClick={() => setFotos(x => x.filter((_, j) => j !== i))} aria-label="Quitar foto"><X size={14} /></button></span>
          ))}
        </div>
      )}
      {fotos.length < 10 && <BotonesFoto otra={fotos.length > 0} alTener={f => setFotos(x => [...x, f])} />}
    </div>
  )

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

        <details className="descuento detalle-cobro">
          <summary>Ver cada plato y su precio</summary>
          <DetalleCuenta items={cuenta.items} descuento={descuento} anticipo={anticipo} />
        </details>

        <h3>¿Cómo pagan?</h3>
        {COBRO.map(m => (
          <div key={m.id} className={`linea-pago ${montos[m.id] > 0 ? 'activa' : ''}`}>
            <button className="metodo" onClick={() => todoEn(m.id)}>
              <m.icono size={18} /> {m.nombre}
            </button>
            <input inputMode="numeric" placeholder="0" value={conPuntos(montos[m.id])}
              onChange={e => setMontos(x => ({ ...x, [m.id]: aNumero(e.target.value) }))} />
          </div>
        ))}

        {montos.fiado > 0 && <ElegirCliente negocioId={negocioId} cliente={cliente} alElegir={setCliente} sugerido={{ nombre: cuenta.tipo === 'domicilio' ? cuenta.nombre : '', telefono: cuenta.telefono }} />}
        {montos.transferencia > 0 && comprobante}

        {montos.efectivo > 0 && (
          <div className="vueltas">
            <label>Le pagaron con
              <input inputMode="numeric" placeholder="opcional" value={conPuntos(recibido)} onChange={e => setRecibido(aNumero(e.target.value))} />
            </label>
            {recibido > 0 && (vueltas >= 0
              ? <p>Vueltas: <strong className="positivo">{pesos(vueltas)}</strong></p>
              : <p className="negativo">Faltan {pesos(-vueltas)}</p>)}
            {devuelta > 0 && (
              <button className={`chip ${modoPropina === 'devuelta' ? 'activo' : ''}`} onClick={() => setModoPropina(m => (m === 'devuelta' ? null : 'devuelta'))}>
                <HeartHandshake size={15} /> Dejaron la devuelta: {pesos(devuelta)} de propina
              </button>
            )}
          </div>
        )}

        <div className="propina">
          <label className="servicio-check">
            <input type="checkbox" checked={modoPropina === 'servicio'} disabled={servicio <= 0}
              onChange={e => setModoPropina(e.target.checked ? 'servicio' : null)} />
            <span className="crece"><strong><HeartHandshake size={16} /> ¿Desea agregar el servicio?</strong>
              <small className="tenue">Pregúntale a la mesa. Es el 5 % de la cuenta y va para el equipo.</small></span>
            <b>{pesos(servicio)}</b>
          </label>
          <label className={`propina-valor ${modoPropina === 'valor' && propina > 0 ? 'activa' : ''}`}>
            <span className="crece"><strong>O dejaron otro valor</strong><small className="tenue">Escribe cuánto dejaron. Ej: 5.000</small></span>
            <input inputMode="numeric" placeholder="$ 0" aria-label="Cuánto dejaron de propina" value={modoPropina === 'valor' ? conPuntos(valorPropina) : ''}
              onChange={e => { const v = aNumero(e.target.value); setValorPropina(v); setModoPropina(v > 0 ? 'valor' : null) }} />
          </label>
          {propina > 0 && modoPropina !== 'devuelta' && (
            <div className="chips">
              <span className="tenue pequeño">{modoPropina === 'servicio' ? 'El servicio lo pagan' : 'La dejaron'} en</span>
              {METODOS.map(m => (
                <button key={m.id} className={`chip mini ${metodoPropina === m.id ? 'activo' : ''}`} onClick={() => setPropinaMetodo(m.id)}>{m.nombre}</button>
              ))}
            </div>
          )}
          {propina > 0 && metodoPropina === 'transferencia' && montos.transferencia === 0 && comprobante}
        </div>

        <details className="descuento">
          <summary>Descuento</summary>
          <input className="campo" inputMode="numeric" placeholder="0" value={conPuntos(descuento)}
            onChange={e => setDescuento(Math.min(total, aNumero(e.target.value)))} />
        </details>

        {suma > 0 && Math.abs(falta) > 0.5 && (
          <p className={falta > 0 ? 'aviso' : 'error'}>{falta > 0 ? `Faltan ${pesos(falta)}` : `Sobran ${pesos(-falta)}`}</p>
        )}
        {error && <p className="error">{error}</p>}
        <button className="boton exito grande" onClick={cobrar} disabled={enviando || Math.abs(falta) > 0.5 || (montos.fiado > 0 && !cliente)}>
          {enviando ? 'Cobrando…' : montos.fiado > 0 && !cliente ? 'Elige a quién se le fía' : montos.fiado > 0 && montos.fiado === aPagar ? `Fiar ${pesos(aPagar)} a ${cliente.nombre}${propina > 0 ? ` + propina ${pesos(propina)}` : ''}` : `Cobrar ${pesos(aPagar)}${propina > 0 ? ` + propina ${pesos(propina)}` : ''}`}
        </button>
      </div>
    </div>
  )
}
