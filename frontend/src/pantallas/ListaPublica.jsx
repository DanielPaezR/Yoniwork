// Lista compartida por enlace: la abren los que están en la actividad con
// Yoni, sin usuario ni clave. Ven lo que falta, piden algo más (a él le llega
// notificación) y, si él lo permitió, el encargado marca lo que consigue.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Send, Check, CalendarDays, MapPin, Hand } from 'lucide-react'
import { uuid } from '../servicios/api'
import { horaCorta } from '../servicios/personal'
import { diaBonito } from '../servicios/agenda'

async function api(metodo, ruta, cuerpo) {
  const r = await fetch('/api/publico' + ruta, {
    method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  }).catch(() => { throw new Error('Sin conexión. Revisa tu internet e intenta otra vez.') })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || 'Algo salió mal')
  return d
}

const leer = k => { try { return localStorage.getItem(k) || '' } catch { return '' } }
const guardar = (k, v) => { try { localStorage.setItem(k, v) } catch {} }

export default function ListaPublica() {
  const { token } = useParams()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [nombre, setNombre] = useState(() => leer('lista_nombre'))
  const [pidiendoNombre, setPidiendoNombre] = useState(false)
  const [texto, setTexto] = useState('')
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)
  const pendiente = useRef(null) // lo que se iba a hacer cuando faltaba el nombre
  const entrada = useRef(null)

  const cargar = useCallback(() => api('GET', `/lista/${token}`).then(d => { setDatos(d); setError('') }).catch(e => setError(e.message)), [token])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && cargar(), 15000)
    return () => clearInterval(t)
  }, [cargar])
  useEffect(() => { if (datos) document.title = `${datos.emoji || '📝'} ${datos.titulo}` }, [datos])

  const conNombre = accion => {
    if (nombre.trim()) return accion(nombre.trim())
    pendiente.current = accion
    setPidiendoNombre(true)
  }
  function listoNombre(e) {
    e.preventDefault()
    const n = nombre.trim()
    if (!n) return
    guardar('lista_nombre', n)
    setPidiendoNombre(false)
    const a = pendiente.current; pendiente.current = null
    a?.(n)
  }

  function pedir(e) {
    e.preventDefault()
    const t = texto.trim()
    if (!t) return entrada.current?.focus()
    conNombre(async n => {
      setEnviando(true)
      try {
        await api('POST', `/lista/${token}/pedir`, { texto: t, nombre: n, client_uuid: uuid() })
        setTexto('')
        setAviso(`Listo, ${datos.de} ya lo ve en su lista 👍`)
        setTimeout(() => setAviso(''), 3500)
        await cargar()
      } catch (err) { alert(err.message) } finally { setEnviando(false) }
    })
  }

  const puedeMarcar = datos?.permiso === 'marcar'
  function marcar(i) {
    if (!puedeMarcar) return
    conNombre(async n => {
      const hecho = !i.hecho
      setDatos(d => ({ ...d, items: d.items.map(x => (x.id === i.id ? { ...x, hecho, hecho_por: hecho ? n : null } : x)) }))
      navigator.vibrate?.(10)
      try { await api('PATCH', `/lista/${token}/items/${i.id}`, { hecho, nombre: n }) } catch (err) { alert(err.message) }
      cargar()
    })
  }

  if (error && !datos) return <div className="lp"><div className="lp-error"><span>📝</span><p>{error}</p></div></div>
  if (!datos) return <div className="lp"><p className="tenue lp-cargando">Cargando…</p></div>

  const faltan = datos.items.filter(i => !i.hecho)
  const hechas = datos.items.filter(i => i.hecho)
  const total = datos.items.length

  const fila = i => (
    <button key={i.id} className={`lista-cosa lp-cosa ${i.hecho ? 'hecho' : ''} ${puedeMarcar ? '' : 'solo-ver'}`} onClick={() => marcar(i)} disabled={!puedeMarcar}>
      <span className="ag-check">{i.hecho && <Check size={15} strokeWidth={3} />}</span>
      <span className="crece">
        <span>{i.texto}</span>
        {(i.pedido_por || (i.hecho && i.hecho_por)) && (
          <small className="lista-quien">{i.pedido_por && `🙋 ${i.pedido_por}`}{i.pedido_por && i.hecho && i.hecho_por && ' · '}{i.hecho && i.hecho_por && `✓ ${i.hecho_por}`}</small>
        )}
      </span>
    </button>
  )

  return (
    <div className="lp">
      <header className="lp-cab">
        <span className="lista-emoji">{datos.emoji || '📝'}</span>
        <div className="crece">
          <small>Lista de {datos.de}</small>
          <h1>{datos.titulo}</h1>
          {(datos.fecha || datos.lugar) && (
            <small className="lp-cuando">
              {datos.fecha && <><CalendarDays size={13} /> {diaBonito(datos.fecha)}{datos.hora ? ` · ${horaCorta(datos.hora)}` : ''}</>}
              {datos.lugar && <> <MapPin size={13} /> {datos.lugar}</>}
            </small>
          )}
        </div>
      </header>
      {total > 0 && (
        <div className="lista-avance lp-avance">
          <span className="barra-avance"><span style={{ width: `${(100 * hechas.length) / total}%` }} /></span>
          <small>{faltan.length ? `Faltan ${faltan.length} de ${total}` : '¡Todo listo! 🎉'}</small>
        </div>
      )}

      <form className="lp-pedir" onSubmit={pedir}>
        <label htmlFor="lp-texto">¿Hace falta algo más?</label>
        <div className="lista-agregar">
          <input id="lp-texto" ref={entrada} className="campo" value={texto} onChange={e => setTexto(e.target.value)} maxLength={200}
            placeholder="Ej: más hielo, 2 extensiones…" enterKeyHint="send" />
          <button className="boton primario" disabled={enviando || !texto.trim()} aria-label="Pedir"><Send size={19} /></button>
        </div>
        {aviso ? <p className="lp-aviso">{aviso}</p> : <small className="tenue">Le llega a {datos.de} al celular. No hace falta llamarlo.</small>}
      </form>

      {puedeMarcar && <p className="lp-permiso"><Hand size={14} /> Puedes marcar lo que ya conseguiste: toca la cosa.</p>}

      <section className="lista-cosas lp-lista">
        <h3>Falta</h3>
        {faltan.map(fila)}
        {!faltan.length && <p className="tenue">Nada por ahora.</p>}
      </section>
      {hechas.length > 0 && (
        <section className="lista-cosas lp-lista">
          <h3>Ya está</h3>
          {hechas.map(fila)}
        </section>
      )}
      {nombre && <p className="tenue lp-soy">Estás como <b>{nombre}</b> · <button className="enlace" onClick={() => setPidiendoNombre(true)}>cambiar</button></p>}

      {pidiendoNombre && (
        <div className="hoja-fondo" onClick={() => setPidiendoNombre(false)}>
          <form className="hoja" onClick={e => e.stopPropagation()} onSubmit={listoNombre}>
            <h2>¿Cómo te llamas?</h2>
            <p className="tenue">Para que {datos.de} sepa quién lo pidió. Solo se pregunta una vez.</p>
            <input className="campo" autoFocus value={nombre} onChange={e => setNombre(e.target.value)} maxLength={60} placeholder="Tu nombre" />
            <button className="boton primario grande" disabled={!nombre.trim()}>Listo</button>
          </form>
        </div>
      )}
    </div>
  )
}
