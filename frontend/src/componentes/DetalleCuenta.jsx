import { useState } from 'react'
import { ArrowLeftRight, ChevronDown } from 'lucide-react'
import { useDatos, pedir } from '../servicios/api'
import { refCuenta, refItem, totalDe } from '../servicios/caja'
import { tituloPlato, textoOpciones } from '../servicios/platos'
import { fechaHora, pesos } from '../utils/formato'

const METODO = { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta (Bold)', fiado: '📒 Fiado' }

// En la lista: "· efectivo", "· efectivo + transferencia" (el fiado ya sale aparte).
const comoPago = c => {
  const l = (c.pagos || []).filter(p => p.metodo !== 'fiado').map(p => (p.metodo === 'tarjeta' ? 'Bold' : p.metodo))
  return l.length ? ` · ${l.join(' + ')}` : ''
}

// Qué suma cada adición: ya viene dentro del precio del plato.
const conCosto = op => [...(op?.elegidas || []), ...(op?.extras || [])].filter(x => x.precio > 0)

// De dónde sale el total: cada plato con su cantidad, su precio y su valor.
export function DetalleCuenta({ items, descuento = 0, anticipo = 0, propina = 0, propinaMetodo = null, pagos = [], fiadoA = null }) {
  const total = totalDe({ items })
  const n = items.reduce((a, i) => a + i.cantidad, 0)
  return (
    <div className="detalle-cuenta">
      {items.map(i => {
        const t = tituloPlato(i), texto = [textoOpciones(t.opciones), i.notas].filter(Boolean).join(' · '), extra = conCosto(i.opciones)
        return (
          <div key={refItem(i)} className="detalle-plato">
            <div className="crece">
              <strong>{t.nombre}</strong>
              <small>{i.cantidad} × {pesos(i.precio)}</small>
              {texto && <small>{texto}</small>}
              {extra.length > 0 && <small>Incluye {extra.map(x => `${x.nombre.toLowerCase()} ${pesos(x.precio)}`).join(' · ')}</small>}
            </div>
            <strong>{pesos(i.precio * i.cantidad)}</strong>
          </div>
        )
      })}
      <div className="cuadre">
        <div className={descuento || anticipo ? '' : 'total'}><span>{descuento || anticipo ? 'Suma' : 'Total'} · {n} {n === 1 ? 'cosa' : 'cosas'}</span><strong>{pesos(total)}</strong></div>
        {descuento > 0 && <div className="negativo"><span>Descuento</span><span>−{pesos(descuento)}</span></div>}
        {anticipo > 0 && <div><span>Anticipo de la reserva</span><span>−{pesos(anticipo)}</span></div>}
        {(descuento > 0 || anticipo > 0) && <div className="total"><span>Total</span><strong>{pesos(Math.max(0, total - descuento - anticipo))}</strong></div>}
        {pagos.map(p => <div key={p.metodo} className="tenue"><span>{METODO[p.metodo] || p.metodo}{p.metodo === 'fiado' && fiadoA ? ` a ${fiadoA}` : ''}</span><span>{pesos(p.monto)}</span></div>)}
        {propina > 0 && <div className="tenue"><span>💛 Propina aparte{propinaMetodo ? ` (${METODO[propinaMetodo].toLowerCase()})` : ''}</span><span>{pesos(propina)}</span></div>}
      </div>
    </div>
  )
}

// Se cobró como efectivo y era transferencia (o al revés). Solo Yoni.
function CorregirPago({ cuenta: c, alCorregir }) {
  const [ocupado, setOcupado] = useState(false)
  const OTRO = { efectivo: 'transferencia', transferencia: 'efectivo' }
  const partes = [
    ...c.pagos.filter(p => OTRO[p.metodo]).map(p => ({ que: 'pago', de: p.metodo, monto: p.monto })),
    ...(c.propina > 0 && OTRO[c.propina_metodo] ? [{ que: 'propina', de: c.propina_metodo, monto: c.propina }] : []),
  ]
  async function pasar({ que, de, monto }) {
    const a = OTRO[de]
    if (!confirm(`¿Pasar ${que === 'propina' ? 'la propina de ' : ''}${pesos(monto)} de ${de} a ${a}?`)) return
    setOcupado(true)
    try { await pedir('POST', `/caja/cuentas/${c.id}/corregir-pago`, { que, de, a }) }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para corregir el pago.' : e.message) }
    await alCorregir()
    setOcupado(false)
  }
  return (
    <div className="corregir-pago">
      {partes.map(p => (
        <button key={p.que + p.de} className="boton chico" disabled={ocupado} onClick={() => pasar(p)}>
          <ArrowLeftRight size={14} /> {p.que === 'propina' ? 'Propina' : pesos(p.monto)}: pasar a {OTRO[p.de]}
        </button>
      ))}
      {c.pago_corregido_en && <small className="tenue">Pago corregido por {c.pago_corregido_por} · {fechaHora(c.pago_corregido_en)}</small>}
    </div>
  )
}

function Cuentas({ cuentas, valor, alCorregir = null }) {
  return cuentas.map(c => (
    <details key={refCuenta(c)} className="detalle-fila">
      <summary>
        <span className="crece"><strong>{c.tipo === 'domicilio' ? '🛵 ' : ''}{c.donde}</strong><small>{fechaHora(c.cerrada_en || c.abierta_en)}{comoPago(c)}{c.fiado_a ? ` · 📒 fiado a ${c.fiado_a}` : ''}</small></span>
        <strong>{pesos(valor(c))}</strong><ChevronDown size={16} className="tenue" />
      </summary>
      <DetalleCuenta items={c.items} descuento={c.descuento} anticipo={c.anticipo} pagos={c.pagos} propina={c.propina} propinaMetodo={c.propina_metodo} fiadoA={c.fiado_a} />
      {alCorregir && <CorregirPago cuenta={c} alCorregir={alCorregir} />}
    </details>
  ))
}

// Lo que hay abierto ahora en las mesas.
export function CuentasAbiertas({ cuentas, mesas }) {
  const con = cuentas.filter(c => c.items.length).map(c => ({ ...c, donde: mesas.find(m => m.id === c.mesa_id)?.nombre || c.nombre || 'Para llevar' }))
  if (!con.length) return <p className="tenue">No hay cuentas abiertas con platos.</p>
  return <Cuentas cuentas={con} valor={c => Math.max(0, totalDe(c) - (c.anticipo || 0))} />
}

// Las cuentas ya cobradas de un turno, para revisarlas plato por plato.
export function Vendido({ negocioId, turnoId, alCambiar }) {
  const { datos, error, recargar } = useDatos(`/caja/ventas?negocio_id=${negocioId}&turno_id=${turnoId}`)
  if (!datos) return <p className="tenue">{error || 'Cargando…'}</p>
  if (!datos.length) return <p className="tenue">Todavía no se ha cobrado ninguna cuenta.</p>
  const pagado = c => c.pagos.reduce((a, p) => a + p.monto, 0)
  return (
    <>
      <p className="tenue">{datos.length} cuenta{datos.length === 1 ? '' : 's'} · <b>{pesos(datos.reduce((a, c) => a + pagado(c), 0))}</b>. Toca una para ver sus platos o corregir cómo pagaron.</p>
      <Cuentas cuentas={datos} valor={pagado} alCorregir={async () => { await recargar(); alCambiar?.() }} />
    </>
  )
}
