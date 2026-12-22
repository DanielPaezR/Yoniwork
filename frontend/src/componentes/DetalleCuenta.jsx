import { ChevronDown } from 'lucide-react'
import { useDatos } from '../servicios/api'
import { refCuenta, refItem, totalDe } from '../servicios/caja'
import { tituloPlato, textoOpciones } from '../servicios/platos'
import { fechaHora, pesos } from '../utils/formato'

const METODO = { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta (Bold)', fiado: '📒 Fiado' }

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
        {propina > 0 && <div className="tenue"><span>💛 Servicio aparte{propinaMetodo ? ` (${METODO[propinaMetodo].toLowerCase()})` : ''}</span><span>{pesos(propina)}</span></div>}
      </div>
    </div>
  )
}

function Cuentas({ cuentas, valor }) {
  return cuentas.map(c => (
    <details key={refCuenta(c)} className="detalle-fila">
      <summary>
        <span className="crece"><strong>{c.tipo === 'domicilio' ? '🛵 ' : ''}{c.donde}</strong><small>{fechaHora(c.cerrada_en || c.abierta_en)}{c.fiado_a ? ` · 📒 fiado a ${c.fiado_a}` : ''}</small></span>
        <strong>{pesos(valor(c))}</strong><ChevronDown size={16} className="tenue" />
      </summary>
      <DetalleCuenta items={c.items} descuento={c.descuento} anticipo={c.anticipo} pagos={c.pagos} propina={c.propina} propinaMetodo={c.propina_metodo} fiadoA={c.fiado_a} />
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
export function Vendido({ negocioId, turnoId }) {
  const { datos, error } = useDatos(`/caja/ventas?negocio_id=${negocioId}&turno_id=${turnoId}`)
  if (!datos) return <p className="tenue">{error || 'Cargando…'}</p>
  if (!datos.length) return <p className="tenue">Todavía no se ha cobrado ninguna cuenta.</p>
  const pagado = c => c.pagos.reduce((a, p) => a + p.monto, 0)
  return (
    <>
      <p className="tenue">{datos.length} cuenta{datos.length === 1 ? '' : 's'} · <b>{pesos(datos.reduce((a, c) => a + pagado(c), 0))}</b>. Toca una para ver sus platos.</p>
      <Cuentas cuentas={datos} valor={pagado} />
    </>
  )
}
