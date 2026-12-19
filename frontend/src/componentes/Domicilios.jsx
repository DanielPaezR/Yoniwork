// Domicilios por WhatsApp. Dos formas de recibirlos, cada cliente usa la que
// quiera:
//  1. Escribe por WhatsApp y Sebastián anota el pedido aquí (+ Domicilio).
//  2. Sebastián le manda el menú del día con el enlace; el cliente arma el
//     pedido en la carta y le llega "por confirmar" a Pedidos.
// Todos quedan en esta lista hasta que se cobran, para que no se pase ninguno.
import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Plus, Bike, ClipboardList, Copy, Send, RefreshCw, Phone, CalendarRange, ChevronRight } from 'lucide-react'
import { escribir, uuid, useDatos, pedir } from '../servicios/api'
import { refCuenta, totalDe } from '../servicios/caja'
import { pesosCorto, fechaLarga } from '../utils/formato'
import { Hoja } from './InventarioHojas'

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

export default function Domicilios({ negocioId, negocio, cuentas, recargar }) {
  const navegar = useNavigate()
  const [hoja, setHoja] = useState(null)
  const doms = cuentas.filter(c => c.tipo === 'domicilio')

  return (
    <section className="tarjeta domicilios">
      <div className="fila-titulo">
        <h3><Bike size={16} /> Domicilios{doms.length ? ` · ${doms.length}` : ''}</h3>
        <button className="boton chico" onClick={() => setHoja('menu')}><ClipboardList size={14} /> Menú del día</button>
      </div>
      {doms.length === 0 && <p className="tenue pequeño">Cuando escriban por WhatsApp, anótalo aquí o mándales el menú con el enlace para que pidan solos.</p>}
      {doms.map(c => {
        const e = estadoDomicilio(c)
        return (
          <button key={refCuenta(c)} className="domicilio-fila" onClick={() => navegar(`/caja/cuenta/${refCuenta(c)}?negocio=${negocioId}`)}>
            <span className={`dom-punto e-${e.clase}`} />
            <div className="crece">
              <strong>{c.nombre || c.telefono || 'Domicilio'}</strong>
              <small className="tenue">{c.direccion || 'Sin dirección'}</small>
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

function NuevoDomicilio({ negocioId, alCerrar, alCrear }) {
  const [f, setF] = useState({ nombre: '', telefono: '', direccion: '', pago_previsto: 'efectivo' })
  const [enviando, setEnviando] = useState(false)
  const cambiar = (k, v) => setF(x => ({ ...x, [k]: v }))
  // Los clientes que repiten: se llenan solos con el celular.
  const conocidos = leer('clientes_domicilio') || {}
  function porTelefono(t) {
    cambiar('telefono', t)
    const c = conocidos[t.replace(/\D/g, '')]
    if (c) setF(x => ({ ...x, telefono: t, nombre: x.nombre || c.nombre, direccion: x.direccion || c.direccion }))
  }
  async function crear() {
    if (!f.nombre.trim() && !f.telefono.trim()) return alert('Escribe el nombre o el celular')
    setEnviando(true)
    const client_uuid = uuid()
    try {
      await escribir('/caja/cuentas', { negocio_id: negocioId, tipo: 'domicilio', ...f, client_uuid }, { descripcion: `Domicilio ${f.nombre || f.telefono}` })
      const tel = f.telefono.replace(/\D/g, '')
      if (tel) { try { localStorage.setItem('clientes_domicilio', JSON.stringify({ ...conocidos, [tel]: { nombre: f.nombre, direccion: f.direccion } })) } catch {} }
      alCrear(client_uuid)
    } catch (e) { alert(e.message); setEnviando(false) }
  }
  return (
    <Hoja titulo="Nuevo domicilio" alCerrar={alCerrar}>
      <input className="campo" inputMode="tel" placeholder="Celular (WhatsApp)" value={f.telefono} onChange={e => porTelefono(e.target.value)} />
      <input className="campo" placeholder="Nombre" value={f.nombre} onChange={e => cambiar('nombre', e.target.value)} />
      <textarea className="campo" rows={2} placeholder="Dirección y cómo llegar" value={f.direccion} onChange={e => cambiar('direccion', e.target.value)} />
      <h3>Paga con</h3>
      <div className="segmentos dos">
        {[['efectivo', 'Efectivo'], ['transferencia', 'Transferencia']].map(([k, t]) => (
          <button key={k} className={`segmento ${f.pago_previsto === k ? 'activo' : ''}`} onClick={() => cambiar('pago_previsto', k)}>{t}</button>
        ))}
      </div>
      <button className="boton primario grande" disabled={enviando} onClick={crear}>Anotar el pedido</button>
    </Hoja>
  )
}

function MenuDelDia({ negocioId, negocio, alCerrar }) {
  const { datos, recargar } = useDatos(`/caja/menu-dia?negocio_id=${negocioId}`)
  const [texto, setTexto] = useState(null)
  const [aviso, setAviso] = useState('')
  const valor = texto ?? (datos?.texto || datos?.del_ciclo?.texto || '')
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
          <p className="tenue pequeño">Escríbelo en la mañana. Se manda por WhatsApp con el enlace para que pidan solos o te respondan.</p>
          <Link to="/menu-ciclo" className="ciclo-resumen">
            <CalendarRange size={18} />
            <span className="crece">{datos.del_ciclo
              ? <>Hoy es el <b>día {datos.del_ciclo.dia} de {datos.del_ciclo.total}</b> del ciclo{datos.ciclo_fin && <> · cubre hasta el {fechaLarga(datos.ciclo_fin)}</>}</>
              : datos.ciclo_fin ? <>El ciclo no cubre hoy (llegó hasta el {fechaLarga(datos.ciclo_fin)})</> : <>Arma el ciclo del menú y sale solo cada día</>}</span>
            <ChevronRight size={16} />
          </Link>
          <textarea className="campo menu-dia-texto" rows={8} value={valor} placeholder={'Sopa de …\nArroz, frijoles, ensalada\nPollo o cerdo\nJugo de …\n$17.000'}
            onChange={e => setTexto(e.target.value)} />
          {!valor && !datos.del_ciclo && datos.anterior && (
            <button className="boton chico" onClick={() => setTexto(datos.anterior.texto)}>Usar el último ({new Date(datos.anterior.fecha).toLocaleDateString('es-CO', { weekday: 'long', timeZone: 'UTC' })})</button>
          )}
          {texto !== null && <button className="boton" onClick={() => guardar()}>Guardar</button>}
          <BebidasDelDia negocioId={negocioId} bebidas={datos.bebidas || []} alGuardar={recargar} />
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

export function DatosDomicilio({ cuenta }) {
  const tel = (cuenta.telefono || '').replace(/\D/g, '')
  const wa = tel ? `https://wa.me/${tel.length === 10 ? '57' + tel : tel}` : null
  return (
    <section className="tarjeta datos-domicilio">
      <div className="fila-titulo">
        <strong><Bike size={15} /> {cuenta.nombre || 'Domicilio'}</strong>
        {cuenta.pago_previsto && <span className="etiqueta azul">Paga con {cuenta.pago_previsto}</span>}
      </div>
      {cuenta.direccion && <p className="dom-direccion">{cuenta.direccion}</p>}
      {tel && (
        <div className="fila">
          <a className="boton chico" href={`tel:${tel}`}><Phone size={14} /> {cuenta.telefono}</a>
          <a className="boton chico whatsapp" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>
        </div>
      )}
    </section>
  )
}

// Bebidas del día: en los platos que la incluyen, cada persona elige una.
const SUGERIDAS = ['Jugo de mora', 'Jugo de maracuyá', 'Jugo de guayaba', 'Limonada', 'Guandolo', 'Jugo de lulo', 'Jugo de mango']
function BebidasDelDia({ negocioId, bebidas, alGuardar }) {
  const [nueva, setNueva] = useState('')
  const [guardando, setGuardando] = useState(false)
  async function guardar(lista) {
    setGuardando(true)
    try { await pedir('PUT', '/caja/menu-dia/bebidas', { negocio_id: negocioId, bebidas: lista }); alGuardar() }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar las bebidas.' : e.message) }
    finally { setGuardando(false) }
  }
  const agregar = b => { const t = b.trim(); if (t && !bebidas.some(x => x.toLowerCase() === t.toLowerCase())) guardar([...bebidas, t]); setNueva('') }
  return (
    <div className="bebidas-dia">
      <h3>🥤 Bebidas del día</h3>
      <p className="tenue pequeño">Con los almuerzos cada persona elige una. Si no escribes ninguna, no se pregunta.</p>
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
    </div>
  )
}
