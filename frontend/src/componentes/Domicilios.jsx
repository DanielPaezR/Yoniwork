// Domicilios por WhatsApp. Dos formas de recibirlos, cada cliente usa la que
// quiera:
//  1. Escribe por WhatsApp y Sebastián anota el pedido aquí (+ Domicilio).
//  2. Sebastián le manda el menú del día con el enlace; el cliente arma el
//     pedido en la carta y le llega "por confirmar" a Pedidos.
// Todos quedan en esta lista hasta que se cobran, para que no se pase ninguno.
import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Plus, Bike, ClipboardList, Copy, Send, RefreshCw, Phone, CalendarRange, ChevronRight, ShoppingBag, Pencil, MapPin } from 'lucide-react'
import { escribir, uuid, useDatos, pedir, sesion } from '../servicios/api'
import { refCuenta, totalDe } from '../servicios/caja'
import { pesos, pesosCorto, fechaLarga, aNumero, conPuntos } from '../utils/formato'
import { Hoja } from './InventarioHojas'
import HoraEntrega from './HoraEntrega'
import PlatosDeHoy from './PlatosDeHoy'

const minutos = f => Math.max(0, Math.floor((Date.now() - new Date(f)) / 60000))
const leer = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }

export function estadoDomicilio(c) {
  const items = c.items.filter(i => i.menu_item_id)
  if (c.enviado_en) return { clase: 'enviado', texto: `🛵 En camino · ${minutos(c.enviado_en)}′` }
  if (c.por_confirmar > 0) return { clase: 'llama', texto: 'Pidió por el enlace · confirmar' }
  if (!items.length) return { clase: 'atender', texto: 'Anotando el pedido' }
  if (items.some(i => i.estado === 'pendiente')) {
    return { clase: items.some(i => i.estado === 'listo') ? 'cocina' : 'cocina', texto: `🍳 En cocina · ${minutos(c.abierta_en)}′` }
  }
  return { clase: 'listo', texto: '🔔 Listo para enviar' }
}

export default function Domicilios({ negocioId, negocio, cuentas, recargar, conMenuDia = true }) {
  const navegar = useNavigate()
  const [hoja, setHoja] = useState(null)
  const doms = cuentas.filter(c => c.tipo === 'domicilio')

  return (
    <section className="tarjeta domicilios">
      <div className="fila-titulo">
        <h3><Bike size={16} /> Domicilios{doms.length ? ` · ${doms.length}` : ''}</h3>
        {conMenuDia && <button className="boton chico" onClick={() => setHoja('menu')}><ClipboardList size={14} /> Menú del día</button>}
      </div>
      {doms.length === 0 && <p className="tenue pequeño">Cuando escriban por WhatsApp, anótalo aquí o mándales el menú con el enlace para que pidan solos.</p>}
      {doms.map(c => {
        const e = estadoDomicilio(c)
        return (
          <button key={refCuenta(c)} className="domicilio-fila" onClick={() => navegar(`/caja/cuenta/${refCuenta(c)}?negocio=${negocioId}`)}>
            <span className={`dom-punto e-${e.clase}`} />
            <div className="crece">
              <strong>{c.nombre || c.telefono || 'Domicilio'}</strong>
              <small className="tenue">{c.entrega === 'recoger' ? '🛍️ Recoge en el local' : [c.direccion, c.barrio].filter(Boolean).join(' · ') || 'Sin dirección'}{c.para_cuando && c.para_cuando !== 'Lo antes posible' ? ` · ${c.para_cuando}` : ''}</small>
              <small className={`dom-estado e-${e.clase}`}>{e.texto}</small>
            </div>
            <strong>{totalDe(c) ? pesosCorto(totalDe(c)) : ''}</strong>
          </button>
        )
      })}
      <button className="boton primario grande" onClick={() => setHoja('nuevo')}><Plus size={16} /> Domicilio</button>

      {hoja === 'nuevo' && <NuevoDomicilio negocioId={negocioId} alCerrar={() => setHoja(null)}
        alCrear={u => { setHoja(null); recargar(); navegar(`/caja/cuenta/${u}?negocio=${negocioId}`) }} />}
      {hoja === 'menu' && <MenuDelDia negocioId={negocioId} negocio={negocio} alCerrar={() => setHoja(null)} />}
    </section>
  )
}

// Barrios y veredas a donde más han llevado, para tocar en vez de escribir.
function BarriosFrecuentes({ negocioId, valor, alElegir }) {
  const { datos } = useDatos(negocioId ? `/caja/barrios?negocio_id=${negocioId}` : null)
  const lista = (datos || []).filter(b => b.toLowerCase() !== (valor || '').trim().toLowerCase())
  if (!lista.length) return null
  return (
    <div className="chips desplazable barrios">
      {lista.map(b => <button key={b} type="button" className="chip mini" onClick={() => alElegir(b)}>{b}</button>)}
    </div>
  )
}

// Formulario con todos los datos del domicilio (para anotarlo y para corregirlo).
function CamposDomicilio({ f, cambiar, porTelefono, negocioId }) {
  const recoger = f.entrega === 'recoger'
  return (
    <>
      <div className="segmentos dos">
        {[['domicilio', '🛵 A domicilio'], ['recoger', '🛍️ Recoge en el local']].map(([k, t]) => (
          <button key={k} className={`segmento ${(f.entrega || 'domicilio') === k ? 'activo' : ''}`} onClick={() => cambiar('entrega', k)}>{t}</button>
        ))}
      </div>
      <input className="campo" placeholder="Nombre" value={f.nombre || ''} onChange={e => cambiar('nombre', e.target.value)} />
      {!recoger && (
        <>
          <input className="campo" placeholder="Dirección (ej. Calle 20 # 18-15)" value={f.direccion || ''} maxLength={200} onChange={e => cambiar('direccion', e.target.value)} />
          <input className="campo" placeholder="Barrio o vereda" value={f.barrio || ''} maxLength={80} onChange={e => cambiar('barrio', e.target.value)} />
          <BarriosFrecuentes negocioId={negocioId} valor={f.barrio} alElegir={b => cambiar('barrio', b)} />
          <input className="campo" placeholder="Punto de referencia (casa azul, junto a…)" value={f.referencia || ''} maxLength={200} onChange={e => cambiar('referencia', e.target.value)} />
        </>
      )}
      <HoraEntrega valor={f.para_cuando} alCambiar={v => cambiar('para_cuando', v)} />
      <h3>Paga con</h3>
      <div className="segmentos dos">
        {[['efectivo', 'Efectivo'], ['transferencia', 'Transferencia']].map(([k, t]) => (
          <button key={k} className={`segmento ${(f.pago_previsto || 'efectivo') === k ? 'activo' : ''}`} onClick={() => cambiar('pago_previsto', k)}>{t}</button>
        ))}
      </div>
      {(f.pago_previsto || 'efectivo') === 'efectivo' && (
        <input className="campo" inputMode="numeric" placeholder="¿Con cuánto paga? (para las vueltas)" value={f.paga_con ? Number(f.paga_con).toLocaleString('es-CO') : ''}
          onChange={e => cambiar('paga_con', e.target.value.replace(/\D/g, ''))} />
      )}
      <input className="campo" inputMode="tel" placeholder="Celular (opcional)" value={f.telefono || ''} onChange={e => (porTelefono || (v => cambiar('telefono', v)))(e.target.value)} />
      <input className="campo" placeholder="Notas (timbre dañado, llamar al llegar…)" value={f.notas_domicilio || ''} maxLength={200} onChange={e => cambiar('notas_domicilio', e.target.value)} />
    </>
  )
}

function NuevoDomicilio({ negocioId, alCerrar, alCrear }) {
  const { datos: carta } = useDatos(`/carta?negocio_id=${negocioId}`)
  const costo = Number(carta?.carta?.domicilio_costo) || 0
  const [cobrarEnvio, setCobrarEnvio] = useState(true)
  const [f, setF] = useState({ entrega: 'domicilio', nombre: '', telefono: '', direccion: '', barrio: '', referencia: '', pago_previsto: 'efectivo', paga_con: '', para_cuando: 'Lo antes posible', notas_domicilio: '' })
  const [enviando, setEnviando] = useState(false)
  const cambiar = (k, v) => setF(x => ({ ...x, [k]: v }))
  // Los clientes que repiten: se llenan solos con el celular.
  const conocidos = leer('clientes_domicilio') || {}
  function porTelefono(t) {
    cambiar('telefono', t)
    const c = conocidos[t.replace(/\D/g, '')]
    if (c) setF(x => ({ ...x, telefono: t, nombre: x.nombre || c.nombre, direccion: x.direccion || c.direccion, barrio: x.barrio || c.barrio || '', referencia: x.referencia || c.referencia || '' }))
  }
  async function crear() {
    if (!f.nombre.trim() && !f.telefono.trim()) return alert('Escribe el nombre')
    const tel = f.telefono.replace(/\D/g, '')
    if (tel && tel.length < 10 && !confirm('El celular tiene menos de 10 números. ¿Seguir así?')) return
    if (f.entrega !== 'recoger' && (!f.direccion.trim() || !f.barrio.trim()) && !confirm(`Falta ${!f.direccion.trim() ? 'la dirección' : 'el barrio'}. ¿Anotarlo así y completarlo después?`)) return
    setEnviando(true)
    const client_uuid = uuid()
    try {
      await escribir('/caja/cuentas', { negocio_id: negocioId, tipo: 'domicilio', ...f, cobrar_envio: cobrarEnvio, client_uuid }, { descripcion: `Domicilio ${f.nombre || f.telefono}` })
      const tel = f.telefono.replace(/\D/g, '')
      if (tel) { try { localStorage.setItem('clientes_domicilio', JSON.stringify({ ...conocidos, [tel]: { nombre: f.nombre, direccion: f.direccion, barrio: f.barrio, referencia: f.referencia } })) } catch {} }
      alCrear(client_uuid)
    } catch (e) { alert(e.message); setEnviando(false) }
  }
  return (
    <Hoja titulo="Nuevo domicilio" alCerrar={alCerrar}>
      <CamposDomicilio f={f} cambiar={cambiar} porTelefono={porTelefono} negocioId={negocioId} />
      {f.entrega !== 'recoger' && (costo > 0
        ? <label className="interruptor"><input type="checkbox" checked={cobrarEnvio} onChange={e => setCobrarEnvio(e.target.checked)} /> Cobrar el domicilio ({pesos(costo)})</label>
        : <small className="tenue">El domicilio no tiene costo. Se pone en Más → Carta y juegos → Domicilios.</small>)}
      {carta?.carta?.domicilio_zona && f.entrega !== 'recoger' && <small className="tenue">Llevan a: {carta.carta.domicilio_zona}{carta.carta.domicilio_tiempo ? ` · ${carta.carta.domicilio_tiempo}` : ''}</small>}
      <button className="boton primario grande" disabled={enviando} onClick={crear}>Anotar y elegir los platos</button>
      <p className="tenue pequeño centrado">Todo se puede corregir después en la cuenta del domicilio (✏️ Editar).</p>
    </Hoja>
  )
}

function MenuDelDia({ negocioId, negocio, alCerrar }) {
  const { datos, recargar } = useDatos(`/caja/menu-dia?negocio_id=${negocioId}`)
  const [texto, setTexto] = useState(null)
  const [aviso, setAviso] = useState('')
  const valor = texto ?? (datos?.texto || datos?.texto_platos || '')
  const enlace = datos?.domicilio_token ? `${location.origin}/d/${datos.domicilio_token}` : null
  const dia = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })

  async function guardar(t = valor) {
    try { await pedir('PUT', '/caja/menu-dia', { negocio_id: negocioId, texto: t }); setTexto(null); recargar(); return true }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar el menú.' : e.message); return false }
  }
  async function asegurarEnlace(nuevo = false) {
    if (enlace && !nuevo) return enlace
    const r = await pedir('POST', '/caja/domicilios/enlace', { negocio_id: negocioId, nuevo })
    recargar()
    return `${location.origin}/d/${r.token}`
  }
  async function mensaje() {
    const link = await asegurarEnlace()
    return [`🍽️ *Menú de hoy · ${negocio?.nombre || ''}*`, `_${dia[0].toUpperCase() + dia.slice(1)}_`, '',
      valor.trim(), ...(datos.bebidas?.length ? ['', `🥤 Bebidas del día: ${datos.bebidas.join(', ')}`] : []), '', `📲 Pide aquí o mira toda la carta: ${link}`, 'O respóndenos por aquí con tu pedido y dirección 🙂'].join('\n')
  }
  async function copiar() {
    try {
      if (texto !== null && !(await guardar())) return
      await navigator.clipboard.writeText(await mensaje())
      setAviso('Copiado. Pégalo en WhatsApp o en el estado.')
    } catch (e) { alert(e.message) }
  }
  async function enviar() {
    try {
      if (texto !== null && !(await guardar())) return
      window.open(`https://wa.me/?text=${encodeURIComponent(await mensaje())}`, '_blank')
    } catch (e) { alert(e.message) }
  }
  async function copiarEnlace(nuevo) {
    if (nuevo && !confirm('El enlace anterior deja de servir. ¿Cambiarlo?')) return
    try { await navigator.clipboard.writeText(await asegurarEnlace(nuevo)); setAviso('Enlace copiado.') } catch (e) { alert(e.message) }
  }

  return (
    <Hoja titulo="Menú del día" alCerrar={alCerrar}>
      {!datos && <p className="tenue">Cargando…</p>}
      {datos && (
        <>
          <p className="tenue pequeño">Toca los platos que hay hoy. Con eso salen los botones del pedido y el mensaje de WhatsApp.</p>
          <PlatosDeHoy negocioId={negocioId} alCambiar={recargar} />
          <Link to="/menu-ciclo" className="ciclo-resumen">
            <CalendarRange size={18} />
            <span className="crece">{datos.del_ciclo
              ? <>Hoy es el <b>día {datos.del_ciclo.dia} de {datos.del_ciclo.total}</b> del ciclo{datos.ciclo_fin && <> · cubre hasta el {fechaLarga(datos.ciclo_fin)}</>}</>
              : datos.ciclo_fin ? <>El ciclo no cubre hoy (llegó hasta el {fechaLarga(datos.ciclo_fin)})</> : <>Arma el ciclo del menú y sale solo cada día</>}</span>
            <ChevronRight size={16} />
          </Link>
          <h3>Mensaje para WhatsApp</h3>
          <textarea className="campo menu-dia-texto" rows={8} value={valor} placeholder={'Sopa de …\nArroz, frijoles, ensalada\nPollo o cerdo\nJugo de …\n$17.000'}
            onChange={e => setTexto(e.target.value)} />
          {datos.texto_platos && valor.trim() !== datos.texto_platos.trim() && (
            <button className="boton chico" onClick={() => guardar('')}>Volver a poner los platos de hoy</button>
          )}
          {!valor && datos.anterior && (
            <button className="boton chico" onClick={() => setTexto(datos.anterior.texto)}>Usar el último ({new Date(datos.anterior.fecha).toLocaleDateString('es-CO', { weekday: 'long', timeZone: 'UTC' })})</button>
          )}
          {texto !== null && <button className="boton" onClick={() => guardar()}>Guardar</button>}
          <BebidasDelDia negocioId={negocioId} bebidas={datos.bebidas || []} fijas={datos.bebidas_fijas || []} precioExtra={datos.precio_bebida_extra} precioJarra={datos.precio_jarra_extra} alGuardar={recargar} />
          <div className="fila">
            <button className="boton crece" onClick={copiar} disabled={!valor.trim()}><Copy size={15} /> Copiar</button>
            <button className="boton whatsapp crece" onClick={enviar} disabled={!valor.trim()}><Send size={15} /> WhatsApp</button>
          </div>
          {aviso && <p className="positivo pequeño">{aviso}</p>}
          <h3>Enlace para pedir</h3>
          <p className="tenue pequeño">Muestra el menú de hoy y toda la carta. Los pedidos llegan a Pedidos para confirmarlos (solo con la caja abierta).</p>
          {enlace && <div className="enlace-caja">{enlace}</div>}
          <div className="fila">
            <button className="boton crece" onClick={() => copiarEnlace(false)}><Copy size={15} /> Copiar enlace</button>
            {enlace && <button className="boton" onClick={() => copiarEnlace(true)} aria-label="Cambiar enlace"><RefreshCw size={15} /></button>}
          </div>
        </>
      )}
    </Hoja>
  )
}

export function DatosDomicilio({ negocioId, cuenta, total = 0, alGuardar }) {
  const cambios = useRef({})
  const [editando, setEditando] = useState(null)
  const [aviso, setAviso] = useState('')
  const tel = (cuenta.telefono || '').replace(/\D/g, '')
  const wa = tel ? `https://wa.me/${tel.length === 10 ? '57' + tel : tel}` : null
  const recoger = (cambios.current.entrega ?? cuenta.entrega) === 'recoger'
  const vueltas = cuenta.paga_con > 0 && total > 0 ? cuenta.paga_con - total : null
  const mapa = cuenta.direccion ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([cuenta.direccion, cuenta.barrio, 'Concepción Antioquia'].filter(Boolean).join(', '))}` : null
  const falta = !recoger && (!cuenta.direccion || !cuenta.barrio)

  // Lo que necesita el domiciliario, para pegarlo en WhatsApp.
  async function copiar() {
    const t = [
      `🛵 *${cuenta.nombre || 'Domicilio'}*${cuenta.telefono ? ` · ${cuenta.telefono}` : ''}`,
      cuenta.direccion && `📍 ${cuenta.direccion}${cuenta.barrio ? `, ${cuenta.barrio}` : ''}`,
      cuenta.referencia && `👉 ${cuenta.referencia}`,
      cuenta.para_cuando && cuenta.para_cuando !== 'Lo antes posible' && `🕐 ${cuenta.para_cuando}`,
      total > 0 && `💵 Cobrar ${pesos(total)}${cuenta.pago_previsto === 'transferencia' ? ' (paga por transferencia)' : ''}`,
      vueltas > 0 && `Paga con ${pesos(cuenta.paga_con)}: llevar ${pesos(vueltas)} de vueltas`,
      cuenta.notas_domicilio && `📝 ${cuenta.notas_domicilio}`,
    ].filter(Boolean).join('\n')
    try { await navigator.clipboard.writeText(t); setAviso('Copiado para el domiciliario') } catch { prompt('Copia esto:', t) }
  }
  async function guardar() {
    try { await pedir('PUT', `/caja/cuentas/${refCuenta(cuenta)}/domicilio`, editando); cambios.current = {}; setEditando(null); alGuardar?.() }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para cambiar los datos.' : e.message) }
  }

  // Lugar y hora se cambian aquí mismo y se guardan solos, uno tras otro.
  // `cambios` = lo tocado que todavía no vuelve del servidor.
  const cola = useRef(Promise.resolve())
  const direccionAntes = useRef({})
  const [, redibujar] = useState(0)
  useEffect(() => {
    for (const [k, v] of Object.entries(cambios.current)) if ((cuenta[k] || '') === (v || '')) delete cambios.current[k]
    if (cuenta.direccion || cuenta.barrio) direccionAntes.current = { direccion: cuenta.direccion, barrio: cuenta.barrio, referencia: cuenta.referencia }
  }, [cuenta])
  const ver = { ...cuenta, ...cambios.current }
  function poner(cambio) {
    if (Object.entries(cambio).every(([k, v]) => (ver[k] || '') === (v || ''))) return
    // "Recoge" borra la dirección; si se devuelven a domicilio, vuelve la que había.
    cambios.current = { ...cambios.current, ...(cambio.entrega === 'domicilio' ? direccionAntes.current : {}), ...cambio }
    redibujar(n => n + 1)
    const cuerpo = { ...cuenta, ...cambios.current }
    cola.current = cola.current.then(async () => {
      try { await pedir('PUT', `/caja/cuentas/${refCuenta(cuenta)}/domicilio`, cuerpo) }
      catch (e) { cambios.current = {}; redibujar(n => n + 1); alert(e.message === 'Sin conexión' ? 'Necesitas señal para cambiar la entrega.' : e.message) }
      await alGuardar?.()
    })
  }

  return (
    <section className="tarjeta datos-domicilio">
      <div className="fila-titulo">
        <strong>{recoger ? <ShoppingBag size={15} /> : <Bike size={15} />} {cuenta.nombre || 'Domicilio'}</strong>
        <button className="boton chico" onClick={() => setEditando({ ...cuenta, paga_con: cuenta.paga_con || '' })}><Pencil size={14} /> Editar</button>
      </div>
      <div className="dom-etiquetas">
        {cuenta.pago_previsto && <span className="etiqueta azul">Paga con {cuenta.pago_previsto}{cuenta.paga_con ? ` de ${pesos(cuenta.paga_con)}` : ''}</span>}
      </div>
      <div className="dom-entrega">
        <h3>📍 Lugar de entrega</h3>
        <div className="segmentos dos">
          {[['domicilio', '🛵 A domicilio'], ['recoger', '🛍️ Recoge en el local']].map(([k, t]) => (
            <button key={k} className={`segmento ${(recoger ? 'recoger' : 'domicilio') === k ? 'activo' : ''}`} onClick={() => poner({ entrega: k })}>{t}</button>
          ))}
        </div>
        {!recoger && (
          <>
            <input key={`d${ver.direccion || ''}`} className="campo" placeholder="Dirección (ej. Calle 20 # 18-15)" defaultValue={ver.direccion || ''} maxLength={200} onBlur={e => poner({ direccion: e.target.value.trim() })} />
            <input key={`b${ver.barrio || ''}`} className="campo" placeholder="Barrio o vereda" defaultValue={ver.barrio || ''} maxLength={80} onBlur={e => poner({ barrio: e.target.value.trim() })} />
            {!ver.barrio && <BarriosFrecuentes negocioId={negocioId} alElegir={b => poner({ barrio: b })} />}
          </>
        )}
        <HoraEntrega valor={ver.para_cuando} alCambiar={v => poner({ para_cuando: v })} />
      </div>
      {!recoger && cuenta.referencia && <p className="tenue pequeño">👉 {cuenta.referencia}</p>}
      {cuenta.notas_domicilio && <p className="tenue pequeño">📝 {cuenta.notas_domicilio}</p>}
      {vueltas > 0 && <p className="positivo pequeño">Llevar {pesos(vueltas)} de vueltas</p>}
      {vueltas !== null && vueltas < 0 && <p className="negativo pequeño">Dijo que paga con {pesos(cuenta.paga_con)} y el total es {pesos(total)}</p>}
      {falta && <p className="aviso pequeño">Falta {!cuenta.direccion ? 'la dirección' : 'el barrio'}. Escríbelo arriba.</p>}
      <div className="fila envolver">
        {tel && <a className="boton chico" href={`tel:${tel}`}><Phone size={14} /> Llamar</a>}
        {wa && <a className="boton chico whatsapp" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
        {mapa && <a className="boton chico" href={mapa} target="_blank" rel="noreferrer"><MapPin size={14} /> Mapa</a>}
        {!recoger && <button className="boton chico" onClick={copiar}><Copy size={14} /> Para el domiciliario</button>}
      </div>
      {aviso && <p className="positivo pequeño">{aviso}</p>}
      {editando && (
        <Hoja titulo="Datos del domicilio" alCerrar={() => setEditando(null)}>
          <CamposDomicilio negocioId={negocioId} f={editando} cambiar={(k, v) => setEditando(x => ({ ...x, [k]: v }))} />
          <button className="boton primario grande" onClick={guardar}>Guardar</button>
        </Hoja>
      )}
    </section>
  )
}

// Bebidas del día: en los platos que la incluyen, cada persona elige una.
const SUGERIDAS = ['Jugo de mora', 'Jugo de maracuyá', 'Jugo de guayaba', 'Limonada', 'Jugo de lulo', 'Jugo de mango']
function BebidasDelDia({ negocioId, bebidas, fijas = [], precioExtra, precioJarra, alGuardar }) {
  const [nueva, setNueva] = useState('')
  const [nuevaFija, setNuevaFija] = useState('')
  const [guardando, setGuardando] = useState(false)
  async function guardar(lista, ruta = 'bebidas') {
    setGuardando(true)
    try { await pedir('PUT', `/caja/menu-dia/${ruta}`, { negocio_id: negocioId, bebidas: lista }); alGuardar() }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar las bebidas.' : e.message) }
    finally { setGuardando(false) }
  }
  const [precio, setPrecio] = useState(null)
  const [jarra, setJarra] = useState(null)
  const esAdmin = sesion.usuario()?.rol === 'admin'
  async function guardarPrecio(valor, esJarra) {
    setGuardando(true)
    try { await pedir('PUT', '/caja/menu-dia/bebida-extra', { negocio_id: negocioId, precio: valor, jarra: esJarra }); esJarra ? setJarra(null) : setPrecio(null); alGuardar() }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar el precio.' : e.message) }
    finally { setGuardando(false) }
  }
  const agregar = b => { const t = b.trim(); if (t && !bebidas.some(x => x.toLowerCase() === t.toLowerCase())) guardar([...bebidas, t]); setNueva('') }
  const agregarFija = b => { const t = b.trim(); if (t && !fijas.some(x => x.toLowerCase() === t.toLowerCase())) guardar([...fijas, t], 'bebidas-fijas'); setNuevaFija('') }
  return (
    <div className="bebidas-dia">
      <h3>🥤 Bebidas del día</h3>
      <p className="tenue pequeño">
        Con los almuerzos cada persona elige una: el jugo de hoy{fijas.length ? ` o ${fijas.join(', ').toLowerCase()}` : ''}.
        {fijas.length ? ' Si no escribes el jugo, se pregunta "Jugo del día".' : ' Si no escribes ninguna, no se pregunta.'}
      </p>
      <div className="chips">
        {bebidas.map(b => (
          <button key={b} className="chip activo" disabled={guardando} onClick={() => guardar(bebidas.filter(x => x !== b))}>{b} ✕</button>
        ))}
        {!bebidas.length && <span className="tenue pequeño">Hoy no hay bebidas escritas.</span>}
      </div>
      <form className="fila" onSubmit={e => { e.preventDefault(); agregar(nueva) }}>
        <input className="campo crece" placeholder="Ej. Jugo de mora" value={nueva} maxLength={40} onChange={e => setNueva(e.target.value)} />
        <button className="boton" disabled={!nueva.trim() || guardando}>Agregar</button>
      </form>
      <div className="chips desplazable">
        {SUGERIDAS.filter(s => !bebidas.some(b => b.toLowerCase() === s.toLowerCase())).map(s => (
          <button key={s} className="chip mini" disabled={guardando} onClick={() => agregar(s)}>+ {s}</button>
        ))}
      </div>
      <h4 className="bebidas-fijas-titulo">Siempre hay (todos los días)</h4>
      <div className="chips">
        {fijas.map(b => (
          <button key={b} className="chip activo" disabled={guardando} onClick={() => confirm(`¿Quitar ${b} de las bebidas de todos los días?`) && guardar(fijas.filter(x => x !== b), 'bebidas-fijas')}>{b} ✕</button>
        ))}
        {!fijas.length && <span className="tenue pequeño">Ninguna. Ej. Guandolo.</span>}
      </div>
      <form className="fila" onSubmit={e => { e.preventDefault(); agregarFija(nuevaFija) }}>
        <input className="campo crece" placeholder="Ej. Guandolo" value={nuevaFija} maxLength={40} onChange={e => setNuevaFija(e.target.value)} />
        <button className="boton" disabled={!nuevaFija.trim() || guardando}>Agregar</button>
      </form>
      {precioExtra != null && <>
        <h4 className="bebidas-fijas-titulo">Bebida adicional</h4>
        <p className="tenue pequeño">Las que piden con los platos van incluidas. {precioExtra > 0 ? `Las que piden después valen ${pesos(precioExtra)} cada una.` : 'Las que piden después no se cobran.'}</p>
        {esAdmin && <form className="fila" onSubmit={e => { e.preventDefault(); guardarPrecio(precio, false) }}>
          <input className="campo crece" inputMode="numeric" aria-label="Precio del jugo extra" value={conPuntos(precio ?? precioExtra)} onChange={e => setPrecio(aNumero(e.target.value))} />
          <button className="boton" disabled={precio == null || guardando}>Guardar</button>
        </form>}
      </>}
      {precioJarra != null && <>
        <h4 className="bebidas-fijas-titulo">Jarra adicional</h4>
        <p className="tenue pequeño">Con los platos puede reemplazar los vasos (alcanza para 6). {precioJarra > 0 ? `Si la piden después vale ${pesos(precioJarra)}.` : 'Si la piden después no se cobra.'}</p>
        {esAdmin && <form className="fila" onSubmit={e => { e.preventDefault(); guardarPrecio(jarra, true) }}>
          <input className="campo crece" inputMode="numeric" aria-label="Precio de la jarra extra" value={conPuntos(jarra ?? precioJarra)} onChange={e => setJarra(aNumero(e.target.value))} />
          <button className="boton" disabled={jarra == null || guardando}>Guardar</button>
        </form>}
      </>}
    </div>
  )
}
