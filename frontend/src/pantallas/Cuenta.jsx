import { useMemo, useState } from 'react'
import Cabecera from '../componentes/Cabecera'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Link } from 'react-router-dom'
import { Minus, Plus, Search, Clock, Trash2, Wallet, CalendarHeart, QrCode } from 'lucide-react'
import { escribir, uuid } from '../servicios/api'
import { useCaja, refCuenta, refItem, totalDe } from '../servicios/caja'
import { pesos, pesosCorto } from '../utils/formato'
import Cobrar from '../componentes/Cobrar'

export default function Cuenta() {
  const { ref } = useParams()
  const [params] = useSearchParams()
  const negocioId = Number(params.get('negocio'))
  const caja = useCaja(negocioId)
  const navegar = useNavigate()
  const [buscar, setBuscar] = useState('')
  const [categoria, setCategoria] = useState(null)
  const [cobrando, setCobrando] = useState(params.get('cobrar') === '1')

  const cuenta = caja.estado?.cuentas?.find(c => c.client_uuid === ref || String(c.id) === ref)
  const mesa = caja.mesas?.mesas.find(m => m.id === cuenta?.mesa_id)
  const titulo = mesa ? `Mesa ${mesa.nombre}` : cuenta?.nombre || 'Cuenta'

  const platos = useMemo(() => {
    const items = caja.menu?.items || []
    const q = buscar.trim().toLowerCase()
    return items.filter(i => (!categoria || i.categoria_id === categoria) && (!q || i.nombre.toLowerCase().includes(q)))
  }, [caja.menu, buscar, categoria])

  // Si la cuenta ya no está abierta (se cobró o anuló), volver a la caja.
  if (caja.estado && !caja.cargando && !cuenta) {
    return (
      <div className="vacio">
        <h2>Esta cuenta ya no está abierta</h2>
        <button className="boton primario" onClick={() => navegar('/caja')}>Volver a la caja</button>
      </div>
    )
  }
  if (!cuenta) return <p className="tenue">Cargando…</p>

  const total = totalDe(cuenta)
  const refC = refCuenta(cuenta)
  const anticipo = cuenta.anticipo || 0
  const faltaMinimo = Math.max(0, (cuenta.consumo_minimo || 0) - total)

  async function completarMinimo() {
    if (!confirm(`Se agrega "Consumo mínimo (diferencia)" por ${pesos(faltaMinimo)}. ¿Sigo?`)) return
    try {
      await escribir(`/caja/cuentas/${refC}/items`,
        { ajuste_minimo: true, nombre: 'Consumo mínimo (diferencia)', precio: faltaMinimo, cantidad: 1, client_uuid: uuid() },
        { descripcion: `${titulo}: completar consumo mínimo` })
    } catch (e) { alert(e.message) }
    caja.recargar()
  }

  async function agregar(plato) {
    if (!plato.disponible) return
    // Si ya está el mismo plato sin notas, se sube la cantidad.
    const igual = cuenta.items.find(i => i.menu_item_id === plato.id && !i.notas)
    try {
      if (igual) {
        await escribir(`/caja/items/${refItem(igual)}`, { cantidad: igual.cantidad + 1 },
          { metodo: 'PATCH', descripcion: `${titulo}: ${plato.nombre} ×${igual.cantidad + 1}` })
      } else {
        await escribir(`/caja/cuentas/${refC}/items`,
          { menu_item_id: plato.id, cantidad: 1, nombre: plato.nombre, precio: plato.precio, client_uuid: uuid() },
          { descripcion: `${titulo}: ${plato.nombre}` })
      }
    } catch (e) { alert(e.message) }
    caja.recargar()
  }

  async function cambiar(item, cantidad) {
    try {
      await escribir(`/caja/items/${refItem(item)}`, { cantidad },
        { metodo: 'PATCH', descripcion: `${titulo}: ${item.nombre} ×${cantidad}` })
    } catch (e) { alert(e.message) }
    caja.recargar()
  }

  async function anular() {
    if (!confirm(cuenta.items.length ? '¿Anular esta cuenta? Los platos no se cobran.' : '¿Quitar esta cuenta vacía?')) return
    try {
      await escribir(`/caja/cuentas/${refC}/anular`, {}, { descripcion: `Anular ${titulo}` })
      navegar('/caja')
    } catch (e) { alert(e.message) }
  }

  return (
    <>
      <Cabecera titulo={titulo} ayuda="cuenta" alVolver={() => navegar('/caja')}>
        <button className="icono" onClick={anular} aria-label="Anular cuenta"><Trash2 size={20} /></button>
      </Cabecera>

      {cuenta.reserva_id && (
        <section className="tarjeta reserva-cuenta">
          <div className="fila-titulo">
            <strong><CalendarHeart size={15} /> Reserva</strong>
            <small className="tenue">mínimo {pesosCorto(cuenta.consumo_minimo)}{anticipo > 0 ? ` · anticipo ${pesosCorto(anticipo)}` : ''}</small>
          </div>
          {faltaMinimo > 0
            ? <div className="fila"><span className="crece aviso-texto">Faltan {pesos(faltaMinimo)} para el consumo mínimo</span>
                <button className="boton chico" onClick={completarMinimo}>Cobrar el mínimo</button></div>
            : cuenta.consumo_minimo > 0 && <small className="positivo">Consumo mínimo cumplido ✓</small>}
        </section>
      )}
      {cuenta.por_confirmar > 0 && (
        <Link to="/barra" className="aviso aviso-link"><QrCode size={15} /> Esta mesa pidió {cuenta.por_confirmar} cosa{cuenta.por_confirmar === 1 ? '' : 's'} por QR: confírmalas en Pedidos</Link>
      )}

      <section className="tarjeta">
        {cuenta.items.length === 0 && <p className="tenue">Toca los platos de abajo para agregarlos.</p>}
        {cuenta.items.map(i => (
          <div key={refItem(i)} className={`item-cuenta ${i.pendiente ? 'pendiente-envio' : ''}`}>
            <div className="crece">
              <strong>{i.nombre}</strong>
              <small className="tenue">{i.pendiente && <Clock size={11} />} {pesos(i.precio)}{i.notas ? ' · ' + i.notas : ''}</small>
            </div>
            <div className="contador">
              <button onClick={() => cambiar(i, i.cantidad - 1)} aria-label="Menos"><Minus size={16} /></button>
              <span>{i.cantidad}</span>
              <button onClick={() => cambiar(i, i.cantidad + 1)} aria-label="Más"><Plus size={16} /></button>
            </div>
            <strong className="item-total">{pesos(i.precio * i.cantidad)}</strong>
          </div>
        ))}
      </section>

      <div className="buscador">
        <Search size={16} />
        <input placeholder="Buscar plato o bebida" value={buscar} onChange={e => setBuscar(e.target.value)} />
      </div>
      <div className="chips desplazable">
        <button className={`chip ${!categoria ? 'activo' : ''}`} onClick={() => setCategoria(null)}>Todo</button>
        {(caja.menu?.categorias || []).map(c => (
          <button key={c.id} className={`chip ${categoria === c.id ? 'activo' : ''}`} onClick={() => setCategoria(c.id)}>{c.nombre}</button>
        ))}
      </div>
      {caja.menu && caja.menu.items.length === 0 && <p className="tenue">El menú está vacío. Yoni lo arma en Más → Menú y mesas.</p>}
      <div className="platos">
        {platos.map(p => {
          const n = cuenta.items.filter(i => i.menu_item_id === p.id).reduce((a, i) => a + i.cantidad, 0)
          return (
            <button key={p.id} className={`plato ${p.disponible ? '' : 'agotado'}`} onClick={() => agregar(p)}>
              <span>{p.nombre}</span>
              <small>{p.disponible ? pesos(p.precio) : 'Agotado'}</small>
              {n > 0 && <b className="insignia">{n}</b>}
            </button>
          )
        })}
      </div>

      <div className="barra-cobro">
        <div><small>{anticipo > 0 ? `Total · menos anticipo ${pesosCorto(anticipo)}` : 'Total'}</small><strong>{pesos(Math.max(0, total - anticipo))}</strong></div>
        <button className="boton exito" disabled={!total} onClick={() => setCobrando(true)}><Wallet size={18} /> Cobrar</button>
      </div>

      {cobrando && (
        <Cobrar negocioId={negocioId} cuenta={cuenta} titulo={titulo} total={total} anticipo={anticipo}
          alCerrar={() => setCobrando(false)}
          alCobrar={() => { setCobrando(false); caja.recargar(); navegar('/caja') }} />
      )}
    </>
  )
}
