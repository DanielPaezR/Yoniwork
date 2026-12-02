import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Phone, Truck, ClipboardList, PackageCheck, AlertTriangle, Clock, ChevronRight } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import { EditarProveedor, EditarInsumo, RecibirPedido, PagarPedido } from '../componentes/InventarioHojas'
import { useDatos, pedir, sesion } from '../servicios/api'
import { negocioCaja } from '../servicios/caja'
import { pesos, pesosCorto, cantidad, fechaCorta, hace } from '../utils/formato'

const PESTANAS = [['proveedores', 'Proveedores'], ['inventario', 'Inventario'], ['pedidos', 'Pedidos']]

export default function Inventario() {
  const usuario = sesion.usuario()
  const esAdmin = usuario?.rol === 'admin'
  const [params, setParams] = useSearchParams()
  const pestana = params.get('ver') || 'proveedores'
  const { datos: negocios } = useDatos('/negocios')
  const [negocioId, setNegocioId] = useState(negocioCaja())
  const id = negocioId || negocios?.[0]?.id || null

  function elegir(nid) {
    localStorage.setItem('negocio_caja', nid)
    setNegocioId(nid)
  }

  return (
    <>
      <Cabecera titulo="Proveedores e inventario" ayuda="proveedores" />
      {esAdmin && (
        <div className="chips desplazable">
          {(negocios || []).map(n => (
            <button key={n.id} className={`chip cuenta ${id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
              onClick={() => elegir(n.id)}>{n.nombre}</button>
          ))}
        </div>
      )}
      <div className="segmentos">
        {PESTANAS.map(([k, t]) => (
          <button key={k} className={`segmento ${pestana === k ? 'activo' : ''}`} onClick={() => setParams({ ver: k }, { replace: true })}>{t}</button>
        ))}
      </div>
      {id && pestana === 'proveedores' && <Proveedores negocioId={id} key={'p' + id} />}
      {id && pestana === 'inventario' && <Insumos negocioId={id} key={'i' + id} />}
      {id && pestana === 'pedidos' && <Pedidos negocioId={id} esAdmin={esAdmin} key={'d' + id} />}
    </>
  )
}

// ---------- proveedores ----------
function Proveedores({ negocioId }) {
  const { datos, recargar, desdeCache, en } = useDatos(`/proveedores?negocio_id=${negocioId}`)
  const [editando, setEditando] = useState(null)
  const navegar = useNavigate()
  if (!datos) return <p className="tenue">Cargando…</p>

  const ordenados = [...datos].sort((a, b) => (b.toca_pedir - a.toca_pedir) || ((a.dias_para_pedir ?? 99) - (b.dias_para_pedir ?? 99)))
  return (
    <>
      {desdeCache && en && <p className="aviso">Sin señal: datos de {hace(en)}</p>}
      {datos.length === 0 && (
        <div className="vacio"><Truck size={36} /><p>Agrega los proveedores (unos 11) con su teléfono, cada cuánto se les pide y si dan crédito.</p></div>
      )}
      {ordenados.map(p => (
        <section key={p.id} className={`tarjeta proveedor ${p.toca_pedir ? 'toca' : ''}`}>
          <button className="proveedor-cabeza" onClick={() => setEditando(p)}>
            <div className="crece">
              <strong>{p.nombre}</strong>
              <small className="tenue">
                {p.modo_pedido === 'ciclo' ? `Cada ${p.cada_dias} días` : 'Cuando se acabe'}
                {' · '}{p.dias_credito > 0 ? `crédito ${p.dias_credito} días` : 'contra entrega'}
                {' · '}{p.insumos} insumo{p.insumos === 1 ? '' : 's'}
              </small>
            </div>
            <ChevronRight size={18} className="tenue" />
          </button>
          <div className="proveedor-estado">
            {p.pedido_en_camino ? <span className="etiqueta azul"><Truck size={13} /> Pedido en camino</span>
              : p.toca_pedir ? <span className="etiqueta amarilla"><AlertTriangle size={13} /> Toca pedir</span>
              : p.dias_para_pedir !== null ? <span className="etiqueta"><Clock size={13} /> Pedir en {p.dias_para_pedir} día{p.dias_para_pedir === 1 ? '' : 's'}</span>
              : <span className="etiqueta">Pedir cuando se acabe</span>}
            {p.deuda && <span className={`etiqueta ${p.deuda.proxima_fecha && p.deuda.proxima_fecha <= new Date().toISOString().slice(0, 10) ? 'roja' : ''}`}>
              Debes {pesosCorto(p.deuda.total)}{p.deuda.proxima_fecha ? ` · ${fechaCorta(p.deuda.proxima_fecha)}` : ''}
            </span>}
          </div>
          {p.se_acaban.length > 0 && <p className="se-acaban">Se acaban: {p.se_acaban.join(', ')}</p>}
          <div className="fila">
            <button className="boton primario crece" onClick={() => navegar(`/proveedores/${p.id}/pedido`)} disabled={p.insumos === 0}>
              <ClipboardList size={16} /> Hacer pedido
            </button>
            {p.telefono && <a className="boton" href={`tel:${p.telefono}`} aria-label="Llamar"><Phone size={16} /></a>}
          </div>
          {p.insumos === 0 && <small className="tenue">Agrégale insumos en la pestaña Inventario para poder pedirle.</small>}
        </section>
      ))}
      <div className="fab-grupo">
        <button className="fab" onClick={() => setEditando({ nuevo: true })} aria-label="Nuevo proveedor"><Plus /></button>
      </div>
      {editando && <EditarProveedor proveedor={editando} negocioId={negocioId} alCerrar={() => setEditando(null)}
        alGuardar={() => { setEditando(null); recargar() }} />}
    </>
  )
}

// ---------- insumos ----------
function Insumos({ negocioId }) {
  const { datos, recargar, desdeCache, en } = useDatos(`/insumos?negocio_id=${negocioId}`)
  const { datos: proveedores } = useDatos(`/proveedores?negocio_id=${negocioId}`)
  const [editando, setEditando] = useState(null)
  const navegar = useNavigate()
  if (!datos) return <p className="tenue">Cargando…</p>

  const ultimo = datos.reduce((m, i) => (i.fecha_conteo && (!m || i.fecha_conteo > m) ? i.fecha_conteo : m), null)
  const diasConteo = ultimo ? Math.floor((Date.now() - new Date(ultimo).getTime()) / 86400000) : null
  const grupos = [
    ...(proveedores || []).map(p => ({ titulo: p.nombre, items: datos.filter(i => i.proveedor_id === p.id) })),
    { titulo: 'Sin proveedor', items: datos.filter(i => !i.proveedor_id || !(proveedores || []).some(p => p.id === i.proveedor_id)) },
  ].filter(g => g.items.length)
  const bajos = datos.filter(i => i.bajo_minimo || (i.dias_restantes !== null && i.dias_restantes <= 2))

  return (
    <>
      {desdeCache && en && <p className="aviso">Sin señal: datos de {hace(en)}. El conteo se puede hacer igual.</p>}
      <section className={`tarjeta conteo-resumen ${diasConteo === null || diasConteo >= 8 ? 'toca' : ''}`}>
        <div className="crece">
          <strong>{diasConteo === null ? 'Aún no hay conteos' : diasConteo === 0 ? 'Contado hoy' : `Último conteo hace ${diasConteo} día${diasConteo === 1 ? '' : 's'}`}</strong>
          <small>{diasConteo !== null && diasConteo >= 8 ? 'Ya toca contar (cada 8 días)' : 'Se cuenta cada 8 días; con eso se calcula lo que se gasta'}</small>
        </div>
        <button className="boton primario" onClick={() => navegar('/inventario/conteo')} disabled={!datos.length}>
          <PackageCheck size={16} /> Contar
        </button>
      </section>

      {bajos.length > 0 && (
        <section className="datos-interes">
          <p><AlertTriangle size={14} /> Se está acabando: {bajos.map(i => i.nombre).join(', ')}</p>
        </section>
      )}

      {datos.length === 0 && <p className="tenue">Agrega los insumos que se cuentan: carnes, verduras, bebidas, desechables…</p>}
      {grupos.map(g => (
        <section key={g.titulo} className="tarjeta">
          <h3>{g.titulo}</h3>
          {g.items.map(i => (
            <button key={i.id} className="movimiento insumo" onClick={() => setEditando(i)}>
              <div className="crece">
                <strong>{i.nombre}</strong>
                <small>
                  {i.consumo_semana !== null ? `Se gastan ${cantidad(i.consumo_semana)} ${i.unidad_base}/semana` : 'Falta otro conteo para saber cuánto se gasta'}
                  {i.factor_compra !== 1 || i.unidad_compra !== i.unidad_base ? ` · 1 ${i.unidad_compra} = ${cantidad(i.factor_compra)} ${i.unidad_base}` : ''}
                </small>
              </div>
              <div className="insumo-stock">
                <strong className={i.bajo_minimo ? 'negativo' : ''}>{i.stock_estimado === null ? '—' : `${cantidad(i.stock_estimado)} ${i.unidad_base}`}</strong>
                {i.dias_restantes !== null && <small className={i.dias_restantes <= 2 ? 'negativo' : 'tenue'}>alcanza {i.dias_restantes} d</small>}
              </div>
            </button>
          ))}
        </section>
      ))}
      <div className="fab-grupo">
        <button className="fab" onClick={() => setEditando({ nuevo: true })} aria-label="Nuevo insumo"><Plus /></button>
      </div>
      {editando && <EditarInsumo insumo={editando} negocioId={negocioId} proveedores={proveedores || []}
        alCerrar={() => setEditando(null)} alGuardar={() => { setEditando(null); recargar() }} />}
    </>
  )
}

// ---------- pedidos ----------
const ESTADO = {
  pedido: ['En camino', 'azul'],
  recibido: ['Recibido', ''],
  cancelado: ['Cancelado', 'tenue'],
}

function Pedidos({ negocioId, esAdmin }) {
  const { datos, recargar, desdeCache, en } = useDatos(`/pedidos?negocio_id=${negocioId}`)
  const [hoja, setHoja] = useState(null)
  if (!datos) return <p className="tenue">Cargando…</p>

  async function cancelar(p) {
    if (!confirm(`¿Cancelar el pedido a ${p.proveedor}?`)) return
    await pedir('POST', `/pedidos/${p.id}/cancelar`).catch(e => alert(e.message))
    recargar()
  }
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })

  return (
    <>
      {desdeCache && en && <p className="aviso">Sin señal: datos de {hace(en)}</p>}
      {datos.length === 0 && <p className="tenue">Todavía no hay pedidos. Se hacen desde la pestaña Proveedores.</p>}
      {datos.map(p => {
        const [txt, clase] = ESTADO[p.estado] || [p.estado, '']
        const vencido = p.estado === 'recibido' && !p.pagado && p.fecha_limite_pago && p.fecha_limite_pago < hoy
        return (
          <section key={p.id} className="tarjeta pedido">
            <div className="fila-titulo">
              <div>
                <strong>{p.proveedor}</strong>
                <small className="tenue bloque">Pedido {fechaCorta(p.fecha_pedido)} · {p.items} insumo{p.items === 1 ? '' : 's'}</small>
              </div>
              <strong>{pesos(p.total)}</strong>
            </div>
            <div className="proveedor-estado">
              <span className={`etiqueta ${clase}`}>{txt}</span>
              {p.estado === 'recibido' && (p.pagado
                ? <span className="etiqueta verde">Pagado {fechaCorta(p.fecha_pago)}</span>
                : <span className={`etiqueta ${vencido ? 'roja' : 'amarilla'}`}>
                    {vencido ? 'Vencido' : 'Por pagar'}{p.fecha_limite_pago ? ` · ${fechaCorta(p.fecha_limite_pago)}` : ''}
                  </span>)}
            </div>
            {p.estado === 'pedido' && (
              <div className="fila">
                <button className="boton primario crece" onClick={() => setHoja({ tipo: 'recibir', id: p.id })}><PackageCheck size={16} /> Llegó: recibir</button>
                <button className="boton peligro" onClick={() => cancelar(p)}>Cancelar</button>
              </div>
            )}
            {p.estado === 'recibido' && !p.pagado && (
              <button className="boton crece" onClick={() => setHoja({ tipo: 'pagar', id: p.id, total: p.total, proveedor: p.proveedor })}>Pagar {pesos(p.total)}</button>
            )}
          </section>
        )
      })}
      {hoja?.tipo === 'recibir' && <RecibirPedido id={hoja.id} negocioId={negocioId} esAdmin={esAdmin}
        alCerrar={() => setHoja(null)} alGuardar={() => { setHoja(null); recargar() }} />}
      {hoja?.tipo === 'pagar' && <PagarPedido pedido={hoja} negocioId={negocioId} esAdmin={esAdmin}
        alCerrar={() => setHoja(null)} alGuardar={() => { setHoja(null); recargar() }} />}
    </>
  )
}
