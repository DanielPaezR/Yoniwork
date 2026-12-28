// Mi día: lo que el encargado de turno (Sebastián o David) tiene que hacer
// hoy — las tareas de todos los días para marcar y las que van surgiendo —
// y lo que se trajo para el negocio y paga Yoni (legumbres, la tienda de al
// lado, mercancía), más lo que se vendió y se paga afuera (café).
import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Check, Plus, Pencil, Trash2, Sunrise, Sun, Moon, ShoppingBasket, Store, Package, CircleDollarSign, Coffee, ChevronLeft, ChevronRight, CalendarRange, X } from 'lucide-react'
import SelectorNegocio, { useNegocio } from '../componentes/SelectorNegocio'
import Cabecera from '../componentes/Cabecera'
import { AvisoClave } from '../componentes/CambiarClave'
import { Hoja } from '../componentes/InventarioHojas'
import { useDatos, escribir, pedir, uuid, sesion } from '../servicios/api'
import { pesos, aNumero, conPuntos, hoy, sumarDias, fechaLarga } from '../utils/formato'

const MOMENTOS = [
  { id: 'apertura', nombre: 'Al abrir', icono: Sunrise },
  { id: 'dia', nombre: 'Durante el día', icono: Sun },
  { id: 'cierre', nombre: 'Al cerrar', icono: Moon },
]
export const CONCEPTOS = [
  { id: 'legumbres', nombre: 'Legumbres', icono: ShoppingBasket, ayuda: 'Lo de la legumbrería' },
  { id: 'tienda', nombre: 'Tienda de al lado', icono: Store, ayuda: 'Panela y cosas así; se anota allá y Yoni paga cada semana' },
  { id: 'mercancia', nombre: 'Mercancía', icono: Package, ayuda: 'Pedidos que llegan y se guardan' },
  { id: 'otro', nombre: 'Otro', icono: CircleDollarSign, ayuda: '' },
]
const horaDe = t => (t ? new Date(t).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }) : '')

export default function MiDia() {
  const navegar = useNavigate()
  const usuario = sesion.usuario()
  const esAdmin = usuario?.rol === 'admin'
  const esMesero = usuario?.rol === 'mesero' // ve y marca las tareas; lo de plata no
  const sel = useNegocio()
  const { id: negocioId, negocio } = sel
  const [fecha, setFecha] = useState(hoy())
  const esHoy = fecha === hoy()
  const q = negocioId ? `negocio_id=${negocioId}&fecha=${fecha}` : null
  const tareas = useDatos(q && `/tareas?${q}`)
  const compras = useDatos(q && !esMesero && `/compras?${q}`)

  // Cambios que todavía no confirmó el servidor (para que el toque se vea al instante).
  const [marcas, setMarcas] = useState({})
  const [nuevas, setNuevas] = useState([])
  const [texto, setTexto] = useState('')
  const [editando, setEditando] = useState(false)
  const [comprando, setComprando] = useState(null)
  const [pagando, setPagando] = useState(null) // { concepto, total, sin_anotar }

  async function marcarRutina(t) {
    const hecho = !(marcas['r' + t.id] ?? t.hecho)
    setMarcas(m => ({ ...m, ['r' + t.id]: hecho }))
    try { await escribir(`/tareas/rutina/${t.id}`, { fecha, hecho }, { descripcion: `${hecho ? 'Hecho' : 'Sin hacer'}: ${t.titulo}` }); tareas.recargar() }
    catch (e) { alert(e.message); setMarcas(m => ({ ...m, ['r' + t.id]: undefined })) }
  }
  async function marcarSuelta(t) {
    const hecho = !(marcas['s' + (t.client_uuid || t.id)] ?? t.hecho)
    setMarcas(m => ({ ...m, ['s' + (t.client_uuid || t.id)]: hecho }))
    try {
      await escribir(`/tareas/${t.client_uuid || t.id}`, { hecho }, { metodo: 'PATCH', descripcion: `${hecho ? 'Hecho' : 'Sin hacer'}: ${t.titulo}` })
      tareas.recargar()
    } catch (e) { alert(e.message) }
  }
  async function agregar(e) {
    e.preventDefault()
    const titulo = texto.trim()
    if (!titulo) return
    const t = { client_uuid: uuid(), titulo, fecha, hecho: false, creado_por: usuario?.nombre?.split(' ')[0] }
    setNuevas(l => [...l, t]); setTexto('')
    try {
      const r = await escribir('/tareas', { negocio_id: negocioId, titulo, fecha, client_uuid: t.client_uuid }, { descripcion: `Tarea: ${titulo}` })
      if (!r.pendiente) { await tareas.recargar(); setNuevas(l => l.filter(x => x.client_uuid !== t.client_uuid)) }
    } catch (err) { alert(err.message); setNuevas(l => l.filter(x => x.client_uuid !== t.client_uuid)) }
  }
  async function quitarSuelta(t) {
    if (!confirm(`¿Quitar "${t.titulo}"?`)) return
    await escribir(`/tareas/${t.client_uuid || t.id}/quitar`, {}, { descripcion: `Quitar tarea: ${t.titulo}` }).catch(e => alert(e.message))
    setNuevas(l => l.filter(x => x.client_uuid !== t.client_uuid)); tareas.recargar()
  }

  const rutina = tareas.datos?.rutina || []
  const sueltas = [...(tareas.datos?.sueltas || []), ...nuevas.filter(n => !(tareas.datos?.sueltas || []).some(s => s.client_uuid === n.client_uuid))]
  const hechoR = t => marcas['r' + t.id] ?? t.hecho
  const hechoS = t => marcas['s' + (t.client_uuid || t.id)] ?? t.hecho
  const total = rutina.length + sueltas.length
  const listas = rutina.filter(hechoR).length + sueltas.filter(hechoS).length
  const c = compras.datos

  return (
    <>
      <Cabecera titulo={esAdmin ? 'Día de los encargados' : 'Mi día'} ayuda="midia" alVolver={esAdmin ? () => navegar(-1) : undefined} />
      <SelectorNegocio de={sel} antes={() => { setMarcas({}); setNuevas([]) }} />
      <AvisoClave />
      <div className="dia-navegar">
        <button className="icono" onClick={() => { setFecha(f => sumarDias(f, -1)); setMarcas({}) }} aria-label="Día anterior"><ChevronLeft size={20} /></button>
        <strong className="crece">{esHoy ? 'Hoy, ' : ''}{fechaLarga(fecha)}</strong>
        <button className="icono" disabled={esHoy} onClick={() => { setFecha(f => sumarDias(f, 1)); setMarcas({}) }} aria-label="Día siguiente"><ChevronRight size={20} /></button>
      </div>

      {/* ---------- tareas ---------- */}
      <section className="tarjeta">
        <div className="fila">
          <h3 className="crece">Tareas {total > 0 && <span className="tenue">· {listas} de {total}</span>}</h3>
          {!esMesero && <button className="boton chico" onClick={() => setEditando(true)}><Pencil size={14} /> Las de todos los días</button>}
        </div>
        {total > 0 && <div className="avance"><i style={{ width: `${(listas / total) * 100}%` }} /></div>}
        {!tareas.datos && <p className="tenue">Cargando…</p>}
        {MOMENTOS.map(m => {
          const l = rutina.filter(t => t.momento === m.id)
          if (!l.length) return null
          return (
            <div key={m.id} className="tareas-grupo">
              <h4><m.icono size={15} /> {m.nombre}</h4>
              {l.map(t => (
                <button key={t.id} className={`tarea ${hechoR(t) ? 'hecha' : ''}`} onClick={() => marcarRutina(t)}>
                  <span className="tarea-check">{hechoR(t) && <Check size={16} />}</span>
                  <span className="crece">{t.titulo}</span>
                  {hechoR(t) && t.hecho_por && <small>{t.hecho_por} · {horaDe(t.hecho_en)}</small>}
                </button>
              ))}
            </div>
          )
        })}
        <div className="tareas-grupo">
          <h4><Plus size={15} /> Lo que surgió</h4>
          {sueltas.map(t => (
            <div key={t.client_uuid || t.id} className={`tarea ${hechoS(t) ? 'hecha' : ''}`}>
              <button className="tarea-toque" onClick={() => marcarSuelta(t)}>
                <span className="tarea-check">{hechoS(t) && <Check size={16} />}</span>
                <span className="crece">
                  {t.titulo}
                  {t.fecha < fecha && !hechoS(t) && <em className="tarea-atrasada"> · desde {fechaLarga(t.fecha, { dia: false })}</em>}
                </span>
                {hechoS(t) && t.hecho_por ? <small>{t.hecho_por} · {horaDe(t.hecho_en)}</small> : t.creado_por && <small>{t.creado_por}</small>}
              </button>
              <button className="icono" aria-label="Quitar" onClick={() => quitarSuelta(t)}><X size={16} /></button>
            </div>
          ))}
          <form className="fila" onSubmit={agregar}>
            <input className="campo crece" placeholder="Algo más por hacer (ej. llamar al del gas)" value={texto} maxLength={160} onChange={e => setTexto(e.target.value)} />
            <button className="boton primario" disabled={!texto.trim()} aria-label="Agregar"><Plus size={18} /></button>
          </form>
        </div>
      </section>

      {esMesero && negocio?.tipo !== 'discoteca' && <Link to="/menu-ciclo" className="ciclo-resumen tarjeta"><CalendarRange size={18} /><span className="crece">Menú del día: escoger los de hoy</span><ChevronRight size={16} /></Link>}

      {/* ---------- compras que paga Yoni ---------- */}
      {!esMesero && negocio?.tipo !== 'discoteca' && (
        <section className="tarjeta">
          <h3>Lo que se trajo {esHoy ? 'hoy' : 'ese día'}</h3>
          <p className="tenue pequeño">Lo paga Yoni, no sale de la caja. Anótalo para saber cuánto se gasta.</p>
          <div className="conceptos">
            {CONCEPTOS.map(k => (
              <button key={k.id} className="concepto" onClick={() => setComprando(k)}>
                <k.icono size={20} /><span>{k.nombre}</span>
              </button>
            ))}
          </div>
          {(c?.compras || []).map(x => {
            const k = CONCEPTOS.find(k => k.id === x.concepto)
            return (
              <div key={x.id} className="compra-fila">
                {k && <k.icono size={18} className="tenue" />}
                <div className="crece">
                  <strong>{k?.nombre}</strong>
                  {x.detalle && <small>{x.detalle}</small>}
                  <small className="tenue">{x.registrado_por} · {horaDe(x.creado_en)}{x.pagado ? ' · pagado' : ''}</small>
                </div>
                <strong>{pesos(x.valor)}</strong>
                {(!x.pagado || esAdmin) && (
                  <button className="icono" aria-label="Quitar" onClick={async () => {
                    if (!confirm('¿Quitar esta compra?')) return
                    try { await pedir('POST', `/compras/${x.id}/quitar`); compras.recargar() } catch (e) { alert(e.message) }
                  }}><Trash2 size={15} /></button>
                )}
              </div>
            )
          })}
          {c && !c.compras.length && <p className="tenue pequeño">Nada anotado {esHoy ? 'todavía' : 'ese día'}.</p>}

          {c?.afuera?.items.length > 0 && (
            <div className="afuera">
              <h4><Coffee size={15} /> Vendido que se paga afuera</h4>
              {c.afuera.items.map(i => (
                <div key={i.id} className="fila-total"><span>{i.cantidad} × {i.nombre} a {pesos(i.costo)}</span><strong>{pesos(i.total)}</strong></div>
              ))}
              {c.afuera.items.length > 1 && <div className="fila-total"><span>Total a pagar afuera</span><strong>{pesos(c.afuera.total)}</strong></div>}
            </div>
          )}

          {c?.por_pagar.total > 0 && (
            <div className="por-pagar">
              <h4>Yoni debe pagar</h4>
              {c.por_pagar.conceptos.map(k => (
                <div key={k.concepto} className="fila-total">
                  <span>{CONCEPTOS.find(x => x.id === k.concepto)?.nombre} <small className="tenue">· desde {fechaLarga(k.desde, { dia: false })}</small></span>
                  <strong>{pesos(k.total)}</strong>
                  {esAdmin && (
                    <button className="boton chico" onClick={() => setPagando(k)}><Check size={14} /> Pagué</button>
                  )}
                </div>
              ))}
            </div>
          )}
          {c?.sin_anotar?.total > 0 && (
            <div className="por-pagar">
              <h4>Pagado, pero sin anotar en Finanzas</h4>
              <p className="tenue pequeño">Mientras no se anote, no se resta de la ganancia.</p>
              {c.sin_anotar.conceptos.map(k => (
                <div key={k.concepto} className="fila-total">
                  <span>{CONCEPTOS.find(x => x.id === k.concepto)?.nombre} <small className="tenue">· desde {fechaLarga(k.desde, { dia: false })}</small></span>
                  <strong>{pesos(k.total)}</strong>
                  <button className="boton chico" onClick={() => setPagando({ ...k, sin_anotar: true })}>Anotar</button>
                </div>
              ))}
            </div>
          )}
          <Link to="/menu-ciclo" className="ciclo-resumen"><CalendarRange size={18} /><span className="crece">Menú del día: escoger los de hoy</span><ChevronRight size={16} /></Link>
        </section>
      )}

      {editando && <EditarRutina negocioId={negocioId} rutina={rutina} alCerrar={() => setEditando(false)} alGuardar={() => { setEditando(false); tareas.recargar() }} />}
      {pagando && <PagarCompras negocioId={negocioId} de={pagando} alCerrar={() => setPagando(null)} alGuardar={() => { setPagando(null); compras.recargar() }} />}
      {comprando && <NuevaCompra negocioId={negocioId} fecha={fecha} concepto={comprando} alCerrar={() => setComprando(null)} alGuardar={() => { setComprando(null); compras.recargar() }} />}
    </>
  )
}

// Yoni pagó: de qué cuenta salió, para que quede como gasto en Finanzas.
function PagarCompras({ negocioId, de, alCerrar, alGuardar }) {
  const { datos: cuentas } = useDatos('/cuentas')
  const [cuenta, setCuenta] = useState(null)
  const [enviando, setEnviando] = useState(false)
  const nombre = CONCEPTOS.find(x => x.id === de.concepto)?.nombre
  async function pagar(resto) {
    setEnviando(true)
    try {
      await pedir('POST', '/compras/pagar', { negocio_id: negocioId, concepto: de.concepto, total: de.total, sin_anotar: !!de.sin_anotar, ...resto })
      alGuardar()
    } catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para pagar.' : e.message); setEnviando(false) }
  }
  return (
    <Hoja titulo={`${de.sin_anotar ? 'Anotar' : 'Pagar'}: ${nombre}`} alCerrar={alCerrar}>
      <div className="total-cobro"><small>Total</small><strong>{pesos(de.total)}</strong></div>
      <h3>¿De dónde salió la plata?</h3>
      <div className="chips">
        {(cuentas || []).map(c => (
          <button key={c.id} className={`chip cuenta ${cuenta === c.id ? 'activo' : ''}`} style={{ '--color': c.color }} onClick={() => setCuenta(c.id)}>{c.nombre}</button>
        ))}
      </div>
      <button className="boton exito grande" disabled={!cuenta || enviando} onClick={() => pagar({ cuenta_id: cuenta })}>{de.sin_anotar ? 'Anotar el gasto' : `Ya pagué ${pesos(de.total)}`}</button>
      <button className="boton grande" disabled={enviando} onClick={() => pagar({ ya_anotado: true })}>Ya anoté este gasto en otra parte</button>
      <p className="tenue centrado">Queda en Finanzas como gasto del negocio. Si ya lo habías puesto a mano o salió de la caja, usa el segundo botón para no contarlo dos veces.</p>
    </Hoja>
  )
}

function NuevaCompra({ negocioId, fecha, concepto, alCerrar, alGuardar }) {
  const [valor, setValor] = useState(0)
  const [detalle, setDetalle] = useState('')
  const [enviando, setEnviando] = useState(false)
  async function guardar(e) {
    e.preventDefault()
    if (!(valor > 0)) return alert('Escribe cuánto costó')
    setEnviando(true)
    try {
      await escribir('/compras', { negocio_id: negocioId, fecha, concepto: concepto.id, valor, detalle }, { descripcion: `${concepto.nombre}: ${pesos(valor)}` })
      alGuardar()
    } catch (err) { alert(err.message); setEnviando(false) }
  }
  return (
    <Hoja titulo={concepto.nombre} alCerrar={alCerrar}>
      {concepto.ayuda && <p className="tenue pequeño">{concepto.ayuda}</p>}
      <form onSubmit={guardar}>
        <input className="campo campo-grande" inputMode="numeric" autoFocus placeholder="$ cuánto" value={valor ? '$ ' + conPuntos(valor) : ''}
          onChange={e => setValor(aNumero(e.target.value))} />
        <input className="campo" placeholder={concepto.id === 'legumbres' ? 'Qué se trajo (ej. tomate, cebolla, cilantro)' : 'Qué fue (opcional)'}
          value={detalle} maxLength={200} onChange={e => setDetalle(e.target.value)} />
        <button className="boton primario grande" disabled={enviando}>Anotar</button>
      </form>
    </Hoja>
  )
}

function EditarRutina({ negocioId, rutina, alCerrar, alGuardar }) {
  const [lista, setLista] = useState(rutina.map(t => ({ id: t.id, titulo: t.titulo, momento: t.momento })))
  const [guardando, setGuardando] = useState(false)
  const poner = (i, c) => setLista(l => l.map((t, j) => (j === i ? { ...t, ...c } : t)))
  async function guardar() {
    setGuardando(true)
    try { await pedir('PUT', '/tareas/rutina', { negocio_id: negocioId, tareas: lista }); alGuardar() }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para cambiar la lista.' : e.message); setGuardando(false) }
  }
  return (
    <Hoja titulo="Tareas de todos los días" alCerrar={alCerrar}>
      <p className="tenue pequeño">Salen cada día para marcarlas. Lo que se hace una sola vez se anota en "Lo que surgió".</p>
      {MOMENTOS.map(m => (
        <div key={m.id} className="tareas-grupo">
          <h4><m.icono size={15} /> {m.nombre}</h4>
          {lista.map((t, i) => t.momento !== m.id ? null : (
            <div key={i} className="fila">
              <input className="campo crece" value={t.titulo} maxLength={120} placeholder="Qué hay que hacer" onChange={e => poner(i, { titulo: e.target.value })} />
              <select className="campo momento-corto" value={t.momento} onChange={e => poner(i, { momento: e.target.value })} aria-label="Cuándo">
                {MOMENTOS.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
              </select>
              <button className="icono" aria-label="Quitar" onClick={() => setLista(l => l.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
            </div>
          ))}
          <button className="boton chico" onClick={() => setLista(l => [...l, { titulo: '', momento: m.id }])}><Plus size={14} /> Agregar</button>
        </div>
      ))}
      <button className="boton primario grande" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</button>
    </Hoja>
  )
}
