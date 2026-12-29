// Pantalla de la cocina: se abre con el código corto (/c/abc234) o el enlace
// largo de antes (/k/…) en cualquier celular viejo, tableta o televisor, sin
// usuario ni clave. Solo para mirar: lo marca listo el mesero desde su celular.
// Se sirve como página aparte (cocina.html, ver cocina.jsx)
// para que cargue liviana: sin el resto de la app ni el service worker.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Volume2, VolumeX, ZoomIn, ZoomOut, Maximize, BellRing, Bike, QrCode, UserRound, Pencil } from 'lucide-react'
import { desbloquearSonido, sonarTimbre, probarModo, elegirModo, modoSonido, diagnostico, MODOS } from '../servicios/sonido'
import { tituloPlato } from '../servicios/platos'
import '../cocina.css'

// Cada cuánto pregunta si hay pedidos nuevos.
const CADA = 8000

async function api(metodo, ruta, cuerpo) {
  const r = await fetch('/api/publico' + ruta, {
    method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined, cache: 'no-store',
  }).catch(() => { throw new Error('Sin conexión') })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(d.error || 'Algo salió mal'), { estado: r.status })
  return d
}

// Platos de pescado: son los que más hay que adelantar. Se reconocen por el
// nombre del plato o por lo que eligieron (Proteína: pescado…).
const PESCADO = /pescad|mojarra|trucha|bagre|tilapia|salm[oó]n|sierra|r[oó]balo|bocachico|cachama|corvina|merluza|bacalao|at[uú]n|camar[oó]n|marisc|ceviche|langostino|sudado de pesc/i
const esPescado = i => PESCADO.test([i.nombre, i.opciones?.presentacion, ...(i.opciones?.elegidas || []).map(e => e.nombre)].filter(Boolean).join(' '))

// El plato con su carne en un solo renglón: "Bandeja con chorizo", "Sopa de
// guineo + pollo sudado". → { nombre, otras } (otras = lo demás que eligieron).
const minuscula = t => t.charAt(0).toLowerCase() + t.slice(1)
// La porción de carne dice cuál es: "Carne de res", "Carne molida", "Pechuga".
const PORCION_CARNE = /^(porci[oó]n(es)?|adici[oó]n(es)?)?( de)? ?(carnes?|prote[ií]nas?)( adicional(es)?)?$/i
const CARNE = /\b(carne|res|cerdo|pollo|pechuga|molida|desmechada|trucha|tilapia|mojarra|pescado|costillas?|lomo|sobrebarriga|churrasco|h[ií]gado|lengua)\b|chicharr|chorizo|morcilla/i
const conNombrePropio = /^(carne|pechuga|chicharr|chorizo|costilla|trucha|tilapia|mojarra|pescado|churrasco|lomo|sobrebarriga|morcilla|h[ií]gado|lengua)/i
const nombreCarne = c => {
  const n = c.trim().replace(/^(con|de) /i, '')
  if (conNombrePropio.test(n)) return mayuscula(n)
  return `Carne ${/^(molida|asada|desmechada|guisada|sudada|frita)/i.test(n) ? '' : 'de '}${minuscula(n)}`
}
// La adición con su carne: "Porción de carne (Cerdo)" → "Carne de cerdo".
const nombreExtra = n => { const m = n.match(/^(.*) \((.+)\)$/); return m && PORCION_CARNE.test(m[1].trim()) ? nombreCarne(m[2]) : n }
const mayuscula = t => t.charAt(0).toUpperCase() + t.slice(1)

function platoCocina(i) {
  const t = tituloPlato(i)
  let el = t.opciones?.elegidas || []
  if (PORCION_CARNE.test(t.nombre.trim())) {
    // Sea cual sea el nombre del grupo, o si las carnes son presentaciones.
    const pres = t.opciones?.presentacion, cual = el.find(e => CARNE.test(e.nombre)) || (!CARNE.test(pres || '') && el[0]) || null
    if (cual) return { nombre: [nombreCarne(cual.nombre), pres && minuscula(pres)].filter(Boolean).join(' '), otras: el.filter(e => e !== cual) }
    if (pres) return { nombre: nombreCarne(pres), otras: el }
  }
  // La cocina no necesita saber que es del menú del día, sino qué va en el
  // plato: "Seco con carne molida". (Lo pedido antes trae "Plato del día".)
  const delDia = el.find(e => e.grupo === 'Plato del día')
  if (delDia) {
    const seco = el.find(e => e.grupo === 'Seco del día' && e.nombre !== 'Sin seco')
    t.nombre = [delDia.nombre, seco && seco.nombre.replace(/^seco con /i, '')].filter(Boolean).join(' + ')
    el = el.filter(e => e !== delDia && e.grupo !== 'Seco del día')
  }
  // "Bandejas" y "Secos" de la carta: la cantidad ya va en el número de al lado.
  const deCarne = /^(bandeja|seco)s?$/i.test(t.nombre)
  const esCarne = e => /carne|prote|pesc|pollo/i.test(e.grupo || '') || CARNE.test(e.nombre)
  // Si el nombre ya dice "carne" ("Empanada de carne"), ahí va cuál es.
  const enNombre = t.nombre === i.nombre && /\bcarne\b/i.test(t.nombre) && el.find(esCarne)
  if (enNombre) t.nombre = t.nombre.replace(/\bcarne\b/i, minuscula(nombreCarne(enNombre.nombre)))
  const conCon = x => (/^(con|sin|de|al|en) /i.test(x) ? minuscula(x) : `con ${minuscula(x)}`)
  const pres = t.opciones?.presentacion
  const partes = [pres && (deCarne ? conCon(pres) : minuscula(pres)),
    ...el.filter(e => esCarne(e) && e !== enNombre).map(e => conCon(e.nombre))]
    .filter(Boolean).map(x => x.replace(/^con carne de (la |el )?/, 'con ')) // corto, para que quepa en un renglón
  const base = deCarne ? t.nombre.replace(/s$/i, '') : t.nombre
  return { nombre: mayuscula([base, ...partes].join(' ')), otras: el.filter(e => !esCarne(e)) }
}

// Los platos iguales de un pedido van juntos con su cantidad (la bebida no
// los separa: va aparte, abajo). Lo cambiado o quitado se deja solo.
function juntarPlatos(items) {
  const grupos = new Map()
  for (const i of items.filter(x => !x.es_bebida)) {
    const op = i.opciones || {}, p = platoCocina(i)
    const k = i.cambiado_en || i.estado === 'anulado' ? `i${i.id}`
      : JSON.stringify([i.estado, p.nombre, p.otras.map(e => [e.grupo, e.nombre]), op.sin, (op.extras || []).map(e => e.nombre), !!op.llevar, !!i.adicional, i.notas || '', i.puesto || null])
    const g = grupos.get(k)
    if (g) g.cantidad += i.cantidad
    else grupos.set(k, { ...i })
  }
  return [...grupos.values()]
}
// Gaseosa, cerveza, chocolate…: "Gaseosa 350 ml Colombiana (sin hielo)".
const bebidaCarta = i => {
  const op = i.opciones || {}
  const elegidas = (op.elegidas || []).map(e => e.nombre)
  // "Chocolate con leche" ya trae el nombre: no se repite.
  const repetido = elegidas.some(e => minuscula(e).startsWith(minuscula(i.nombre)))
  return [!repetido && i.nombre, op.presentacion, ...elegidas, ...(op.sin || []).map(x => `sin ${minuscula(x)}`), ...(op.extras || []).map(e => `+ ${minuscula(e.nombre)}`)].filter(Boolean).join(' ')
    + (i.notas ? ` (${i.notas})` : '') + (op.llevar ? ' · 🥡 llevar' : '')
}
// Las bebidas de lo que falta por entregar, sumadas: [['Guandolo', 3], ['Jarra de jugo del día', 1]].
function sumarBebidas(items) {
  const n = new Map()
  for (const i of items) {
    if (i.es_bebida && i.estado === 'pendiente') n.set(bebidaCarta(i), (n.get(bebidaCarta(i)) || 0) + i.cantidad)
    if (i.estado !== 'pendiente' || !i.opciones?.bebida) continue
    for (const parte of i.opciones.bebida.split(' + ')) {
      const m = parte.match(/^(\d+)×\s*(.+)$/), b = m ? m[2] : parte
      n.set(b, (n.get(b) || 0) + (m ? Number(m[1]) : 1))
    }
  }
  return [...n]
}

const leer = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const guardar = (k, v) => { try { localStorage.setItem(k, v) } catch {} }

// Color de cada una de las 3 tarjetas grandes: es del pedido, no del puesto.
// Al correrse lo conserva, y el que entra toma el que dejó el que salió.
const COLORES = ['amarillo', 'azul', 'rojo']
function repartirColores(antes, claves) {
  const ahora = {}
  for (const k of claves) if (COLORES.includes(antes[k]) && !Object.values(ahora).includes(antes[k])) ahora[k] = antes[k]
  for (const k of claves) if (!ahora[k]) ahora[k] = COLORES.find(c => !Object.values(ahora).includes(c))
  return ahora
}

export default function Cocina() {
  const token = decodeURIComponent(location.pathname.split('/')[2] || '')
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [sinSenal, setSinSenal] = useState(false)
  const [desfase, setDesfase] = useState(0) // reloj del servidor menos el del aparato
  const [, setTic] = useState(0)
  const [letra, setLetra] = useState(() => Number(leer('cocina_letra', 1)) || 1)
  const [sonido, setSonido] = useState(() => leer('cocina_sonido', '1') === '1')
  const [empezado, setEmpezado] = useState(false)
  const vistos = useRef(null)
  // Se guardan para que al recargar la página cada pedido siga con el suyo.
  const colores = useRef(null)
  if (!colores.current) { try { colores.current = JSON.parse(leer('cocina_colores', '{}')) || {} } catch { colores.current = {} } }
  useEffect(() => { if (datos) guardar('cocina_colores', JSON.stringify(colores.current)) })
  // Comandas nuevas: suena UN tono al llegar y quedan marcadas como "NUEVO"
  // hasta que alguien las toque (o pasa un minuto).
  const [nuevas, setNuevas] = useState([])
  const [cambios, setCambios] = useState([]) // comandas que el personal cambió
  const [ocultas, setOcultas] = useState([]) // canceladas que ya vieron
  const [bloqueado, setBloqueado] = useState(false)
  const sonar = useCallback(async () => setBloqueado(!(await sonarTimbre())), [])
  const bloqueo = useRef(null)

  const ultimo = useRef('')
  const cargar = useCallback(async () => {
    try {
      const d = await api('GET', `/cocina/${token}`)
      setDesfase(new Date(d.ahora) - Date.now())
      // Si nada cambió, no se vuelve a dibujar la pantalla (ahorra procesador).
      const firma = JSON.stringify([d.negocio, d.comandas])
      if (firma !== ultimo.current) { ultimo.current = firma; setDatos(d) }
      setError(''); setSinSenal(false)
    } catch (e) {
      if (e.estado === 404) setError(e.message)
      else setSinSenal(true)
    }
  }, [token])

  useEffect(() => {
    cargar()
    const t = setInterval(cargar, CADA)
    const r = setInterval(() => setTic(x => x + 1), 30000)
    return () => { clearInterval(t); clearInterval(r) }
  }, [cargar])

  // Suena (un tono) cuando entra una comanda nueva o el personal cambia una.
  useEffect(() => {
    if (!datos) return
    const abiertas = datos.comandas.filter(c => !c.listo)
    // Firma de cada comanda: si cambia algo (otro plato, cantidad, se quitó…), cambia.
    const firma = c => [c.items.length, c.para_llevar, ...c.items.map(i => `${i.id}:${i.estado === 'anulado' ? 'x' : i.cantidad}:${i.cambiado_en || ''}`)].join('|')
    const actuales = new Map(abiertas.map(c => [c.clave, firma(c)]))
    if (vistos.current) {
      const llegaron = abiertas.filter(c => !vistos.current.has(c.clave)).map(c => c.clave)
      const cambiaron = abiertas.filter(c => vistos.current.has(c.clave) && vistos.current.get(c.clave) !== actuales.get(c.clave)).map(c => c.clave)
      if (llegaron.length) setNuevas(n => [...new Set([...n, ...llegaron])])
      if (cambiaron.length) {
        setCambios(n => [...new Set([...n, ...cambiaron])])
        setOcultas(o => o.filter(k => !cambiaron.includes(k)))
      }
      if ((llegaron.length || cambiaron.length) && sonido) sonar()
    }
    vistos.current = actuales
    // Las que ya salieron dejan de contar como nuevas.
    setNuevas(n => n.filter(k => abiertas.some(c => c.clave === k)))
    setCambios(n => n.filter(k => abiertas.some(c => c.clave === k)))
  }, [datos, sonido, sonar])

  useEffect(() => {
    if (!nuevas.length && !cambios.length) return
    const t = setTimeout(() => { setNuevas([]); setCambios([]) }, 60000)
    return () => clearTimeout(t)
  }, [nuevas, cambios])
  const visto = clave => {
    setNuevas(n => clave ? n.filter(k => k !== clave) : [])
    setCambios(n => clave ? n.filter(k => k !== clave) : [])
  }

  // Que la pantalla no se apague mientras está abierta.
  useEffect(() => {
    if (!empezado) return
    const pedirBloqueo = async () => { try { bloqueo.current = await navigator.wakeLock?.request('screen') } catch {} }
    pedirBloqueo()
    const alVolver = () => document.visibilityState === 'visible' && pedirBloqueo()
    document.addEventListener('visibilitychange', alVolver)
    return () => { document.removeEventListener('visibilitychange', alVolver); bloqueo.current?.release?.() }
  }, [empezado])

  // Pantalla partida en dos: a la izquierda los 3 pedidos más viejos con todo
  // el detalle, en 3 tarjetas de tamaño fijo (si los platos no caben se
  // achica su letra); a la derecha la cola con los demás, que pasa sola.
  const principal = useRef(null)
  const cola = useRef(null)
  const acomodar = useCallback(() => {
    for (const s of principal.current?.children || []) {
      const ul = s.querySelector('ul')
      if (!ul) continue
      const sobra = () => ul.scrollHeight > ul.clientHeight + 1 || ul.scrollWidth > ul.clientWidth + 1
      // La tarjeta no cambia de tamaño: si los platos no caben, se achica
      // la letra de los platos (poco a poco) hasta que quepan.
      let escala = 1
      ul.style.setProperty('--escala', escala)
      while (sobra() && escala > 0.4) ul.style.setProperty('--escala', escala = Math.round((escala - 0.05) * 100) / 100)
    }
  }, [])
  useLayoutEffect(acomodar, [datos, letra, nuevas, cambios, error, acomodar])
  // La cola baja sola un tramo cada 6 segundos y al llegar al final vuelve
  // arriba. Salta de una (sin animación) para no cansar al televisor.
  useEffect(() => {
    const t = setInterval(() => {
      const el = cola.current
      if (!el || el.scrollHeight <= el.clientHeight + 2) return
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) { el.scrollTop = 0; return }
      // Arranca justo en el primer pedido que no se veía completo.
      const fin = el.scrollTop + el.clientHeight
      const siguiente = [...el.querySelectorAll('.cola-pedido')].find(x => x.offsetTop + x.offsetHeight > fin)
      el.scrollTop = siguiente ? siguiente.offsetTop - 8 : el.scrollHeight
    }, 6000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    addEventListener('resize', acomodar)
    return () => removeEventListener('resize', acomodar)
  }, [acomodar])

  useEffect(() => { document.title = datos ? `Cocina · ${datos.negocio.nombre}` : 'Cocina' }, [datos])

  const cambiarLetra = d => { const v = Math.min(1.8, Math.max(0.7, Math.round((letra + d) * 10) / 10)); setLetra(v); guardar('cocina_letra', v) }
  const cambiarSonido = () => { const v = !sonido; setSonido(v); guardar('cocina_sonido', v ? '1' : '0'); if (v) { desbloquearSonido(); sonar() } }
  // desbloquearSonido va primero y sin esperar: tiene que pasar dentro del toque.
  const empezar = () => { desbloquearSonido(); setEmpezado(true); if (sonido) sonar() }
  // Panel para probar las tres formas de sonar y quedarse con la que se oye.
  const [panelSonido, setPanelSonido] = useState(false)
  const [probados, setProbados] = useState({}) // modo → 'sonando' | 'ok' | 'error'
  const [modo, setModo] = useState(modoSonido)
  const [diag, setDiag] = useState(null)
  const probar = () => {
    desbloquearSonido()
    if (!sonido) { setSonido(true); guardar('cocina_sonido', '1') }
    setPanelSonido(true); setProbados({}); setDiag(diagnostico())
  }
  const probarUno = async m => {
    desbloquearSonido()
    setProbados(p => ({ ...p, [m]: 'sonando' }))
    const ok = await probarModo(m)
    setProbados(p => ({ ...p, [m]: ok ? 'ok' : 'error' }))
    setDiag(diagnostico())
    if (ok) setBloqueado(false)
  }
  const quedarse = m => { elegirModo(m); setModo(m); setPanelSonido(false) }
  const pantallaCompleta = () => { try { document.documentElement.requestFullscreen?.() } catch {} }

  if (error) return <div className="cocina cocina-error"><h1>😕</h1><p>{error}</p></div>
  if (!datos) return <div className="cocina cocina-error"><p>Cargando la cocina…</p></div>

  const minutos = f => Math.max(0, Math.floor((Date.now() + desfase - new Date(f)) / 60000))
  const pendientes = datos.comandas.filter(c => !c.listo && !(c.cancelada && ocultas.includes(c.clave)))
  const tarde = pendientes.filter(c => !c.cancelada && minutos(c.creado_en) >= 25).length
  const tiempo = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
  // Lo que se agregó cuando el pedido ya estaba en la cocina.
  const masNuevo = c => c.items.some(i => i.adicional && i.estado !== 'anulado' && minutos(i.creado_en) < 2)
  // Lo entregado sale de la tarjeta; lo que quitaron sí se ve un momento, tachado.
  const enTarjeta = c => c.items.filter(i => !i.es_bebida && i.estado !== 'listo')
  const porHacer = c => c.items.filter(i => i.estado === 'pendiente')
  // Izquierda: los 3 más viejos que siguen vivos. Derecha: todo lo demás.
  const enPrincipal = pendientes.filter(c => !c.cancelada).slice(0, 3)
  colores.current = repartirColores(colores.current, enPrincipal.map(c => c.clave))
  const resto = pendientes.filter(c => !enPrincipal.includes(c))
  const detalle = i => [...platoCocina(i).otras.map(e => e.nombre),
    ...(i.opciones?.sin || []).map(x => `SIN ${x}`), ...(i.opciones?.extras || []).map(e => `+ ${nombreExtra(e.nombre)}`),
    i.opciones?.llevar && '🥡 llevar'].filter(Boolean).join(' · ')
  const pedidoCola = c => {
    const m = minutos(c.creado_en)
    return (
      <div key={c.clave} className={`cola-pedido ${c.cancelada ? 'cancelada' : m >= 25 ? 'tarde' : m >= 15 ? 'demora' : ''} ${c.domicilio ? 'domicilio' : ''} ${nuevas.includes(c.clave) ? 'nueva' : ''}`}>
        <div className="cola-cabeza"><b>{c.domicilio ? '🛵 ' : ''}{nombreDe(c)}</b>{nuevas.includes(c.clave) && <em>NUEVO</em>}<small>{m >= 25 ? '⏰ TARDE ' : m >= 15 ? '⏰ ' : ''}{tiempo(m)}</small></div>
        {c.cancelada ? <div className="cola-cancelado">✕ CANCELARON ESTE PEDIDO</div> : <>
          {c.para_llevar && <div className="cola-llevar">{c.domicilio ? (c.recogen ? '🛍️ Empacar · lo recogen' : '🛵 Empacar para domicilio') : '🥡 Todo para llevar'}</div>}
          {c.para_cuando && <div className="cola-llevar">🕐 {c.para_cuando}</div>}
          {juntarPlatos(porHacer(c)).map(i => (
            <div key={i.id} className={`cola-plato ${esPescado(i) ? 'pescado' : ''}`}>
              <b>{i.cantidad}</b> <span>{i.adicional && <em className="cola-adicional">ADICIONAL</em>}{esPescado(i) ? '🐟 ' : ''}{platoCocina(i).nombre}{detalle(i) && <small> — {detalle(i)}</small>}{i.notas && <i> “{i.notas}”</i>}</span>
            </div>
          ))}
          {sumarBebidas(c.items).length > 0 && <div className="cola-bebidas">🥤 {sumarBebidas(c.items).map(([b, n]) => `${n} ${b}`).join(' · ')}</div>}
        </>}
      </div>
    )
  }
  const nombreDe = c => c.domicilio ? (c.nombre || 'Domicilio') : c.mesa ? (/^\d+$/.test(c.mesa) ? `Mesa ${c.mesa}` : c.mesa) : c.nombre || 'Para llevar'

  return (
    <div className="cocina" style={{ '--letra': letra }}>
      {!empezado && (
        <button className="cocina-empezar" onClick={empezar}>
          <strong>👩‍🍳 Cocina · {datos.negocio.nombre}</strong>
          <span>Toca para empezar</span>
          <small>Así suena cuando llega un pedido y la pantalla no se apaga. Sube el volumen del aparato.</small>
        </button>
      )}
      <header className="cocina-cabecera">
        <div className="cocina-titulo">
          <strong>👩‍🍳 {datos.negocio.nombre}</strong>
        </div>
        <span className="cocina-contador">{pendientes.length}<small>{pendientes.length === 1 ? 'pedido' : 'pedidos'}</small></span>
        {tarde > 0 && <span className="cocina-contador rojo">{tarde}<small>tarde</small></span>}
        {sinSenal && <span className="cocina-sin-senal">Sin señal…</span>}
        <span className="crece" />
        <span className="cocina-hora">{new Date(Date.now() + desfase).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' })}</span>
        <button onClick={() => cambiarLetra(-0.1)} aria-label="Letra más pequeña"><ZoomOut size={20} /></button>
        <button onClick={() => cambiarLetra(0.1)} aria-label="Letra más grande"><ZoomIn size={20} /></button>
        <button onClick={cambiarSonido} aria-label={sonido ? 'Silenciar' : 'Activar sonido'}>{sonido ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
        <button className="cocina-probar" onClick={probar}><BellRing size={18} /> Probar sonido</button>
        <button onClick={pantallaCompleta} aria-label="Pantalla completa"><Maximize size={20} /></button>
      </header>
      {panelSonido && (
        <div className="cocina-sonido-fondo" onClick={e => e.target === e.currentTarget && setPanelSonido(false)}>
          <div className="cocina-sonido">
            <h2>🔔 Probar el timbre</h2>
            <p>Toca cada sonido y fíjate cuál se oye en el televisor. Luego toca <b>Usar este</b> en el que sí sonó.</p>
            <div className="cocina-sonido-modos">
              {MODOS.map(([m, t]) => (
                <div key={m} className={`cocina-sonido-modo ${modo === m ? 'elegido' : ''}`}>
                  <button className="cocina-sonido-probar" onClick={() => probarUno(m)}>▶ {t}</button>
                  <small>{probados[m] === 'sonando' ? 'Sonando…' : probados[m] === 'error' ? `No sonó: ${diag?.resultados[m] || ''}` : probados[m] === 'ok' ? '¿Se oyó?' : modo === m ? 'El que se usa ahora' : ' '}</small>
                  <button className="cocina-sonido-usar" onClick={() => quedarse(m)} disabled={!probados[m] || probados[m] === 'sonando'}>{modo === m ? '✓ En uso' : 'Usar este'}</button>
                </div>
              ))}
            </div>
            <p className="cocina-sonido-ayuda">Si ninguno se oye: el problema está en la salida de audio del aparato o del navegador (no en la app). Prueba poner un video de YouTube en ese mismo navegador: si tampoco suena, revisa el volumen del emulador o de Android (no solo el del televisor).</p>
            {diag && (
              <details className="cocina-sonido-diag">
                <summary>Datos técnicos</summary>
                <div>Modo: {diag.modo} · Web Audio: {diag.webaudio} · MP3: {diag.mp3}</div>
                <div>{Object.entries(diag.resultados).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'Sin pruebas aún'}</div>
                <div>{diag.navegador}</div>
              </details>
            )}
            <button className="cocina-sonido-cerrar" onClick={() => setPanelSonido(false)}>Cerrar</button>
          </div>
        </div>
      )}

      {empezado && sonido && bloqueado && (
        <button className="cocina-aviso amarillo" onClick={() => { desbloquearSonido(); sonar() }}>
          <VolumeX size={22} /> El sonido está bloqueado. Toca aquí para activarlo.
        </button>
      )}
      {(nuevas.length > 0 || cambios.length > 0) && (() => {
        // Un solo aviso, en una línea delgada: lo nuevo y lo que cambiaron.
        const nombres = ks => ks.map(k => pendientes.find(c => c.clave === k)).filter(Boolean).map(nombreDe).join(' · ')
        const cambiados = cambios.filter(k => !nuevas.includes(k))
        return (
          <button className="cocina-aviso delgado" onClick={() => visto()}>
            {nuevas.length > 0 && <span className="av-nuevo"><BellRing size={16} className="campana" /> Nuevo: {nombres(nuevas)}</span>}
            {cambiados.length > 0 && <span className="av-cambio"><Pencil size={15} /> Cambió: {nombres(cambiados)}</span>}
            <small>Toca para ocultar</small>
          </button>
        )
      })()}

      <div className="cocina-cuerpo">
      {pendientes.length === 0 ? <div className="cocina-vacia"><span>🍳</span>Sin pedidos por ahora<small>Cuando llegue uno suena el timbre</small></div> : <>
      <main className="cocina-principal" ref={principal}>
        {enPrincipal.map(c => {
          const m = minutos(c.creado_en)
          const hechos = c.items.filter(i => i.estado === 'listo').length
          const vivos = x => x.items.filter(i => i.estado !== 'anulado')
          const Icono = c.domicilio ? Bike : c.origen === 'qr' ? QrCode : UserRound
          return (
            <section key={c.clave} data-clave={c.clave} onClick={() => (nuevas.includes(c.clave) || cambios.includes(c.clave)) && visto(c.clave)}
              className={`comanda color-${colores.current[c.clave]} ${m >= 25 ? 'tarde' : m >= 15 ? 'demora' : ''} ${nuevas.includes(c.clave) ? 'nueva' : ''} ${cambios.includes(c.clave) ? 'cambiada' : ''} ${c.domicilio ? 'domicilio' : ''}`}>
              <div className="comanda-cabeza">
                {/* El nombre va solo en su renglón y completo: es lo que más importa. */}
                <strong><Icono size={16} className="comanda-icono" /> {nombreDe(c)}</strong>
                <small className="crece">{[c.numero && `#${c.numero}`, c.domicilio ? 'Domicilio' : c.origen === 'qr' ? 'Pedido por QR' : null, c.zona].filter(Boolean).join(' · ')}</small>
                <span className="comanda-min">{m >= 25 ? '⏰ TARDE ' : m >= 15 ? '⏰ ' : ''}{m < 60 ? <><b>{m}</b> min</> : <><b>{Math.floor(m / 60)}</b> h {m % 60 ? `${m % 60} min` : ''}</>}</span>
              </div>
              {nuevas.includes(c.clave) ? <span className="comanda-nueva">NUEVO</span> : cambios.includes(c.clave) && <span className="comanda-nueva cambio">{masNuevo(c) ? 'ADICIONAL' : 'CAMBIÓ'}</span>}
              {c.para_llevar && <div className="comanda-llevar">{c.domicilio ? (c.recogen ? '🛍️ EMPACAR · LO RECOGEN' : '🛵 EMPACAR PARA DOMICILIO') : '🥡 TODO PARA LLEVAR'}{c.para_cuando && <div>🕐 {c.para_cuando.toUpperCase()}</div>}</div>}
              <div className="comanda-avance"><i style={{ width: `${(hechos / Math.max(1, vivos(c).length)) * 100}%` }} /></div>
              {enTarjeta(c).length > 0 && <ul>
                {juntarPlatos(enTarjeta(c)).map((i, k, lista) => {
                  // Los adicionales van de últimos, bajo su propio título.
                  const titulo = i.adicional && !lista[k - 1]?.adicional && <div className="ci-adicional">➕ Adicional</div>
                  if (i.estado === 'anulado') return (
                    <li key={i.id} className={i.adicional ? 'adicional' : ''}>{titulo}<div className="comanda-item anulado"><b className="ci-cant">{i.cantidad}</b>
                      <span className="ci-texto"><span className="ci-nombre">{platoCocina(i).nombre}</span><span className="ci-quitado">QUITARON ESTE PLATO</span></span></div></li>
                  )
                  return (
                    <li key={i.id} className={i.adicional ? 'adicional' : ''}>
                      {titulo}
                      <div className={`comanda-item ${esPescado(i) ? 'pescado' : ''}`}>
                        <b className="ci-cant">{i.cantidad}</b>
                        <span className="ci-texto">
                          <span className="ci-nombre">{esPescado(i) ? '🐟 ' : ''}{platoCocina(i).nombre}{i.puesto ? <small> · P{i.puesto}</small> : null}{i.cambiado_en && <em className="ci-cambio">CAMBIÓ</em>}</span>
                          {platoCocina(i).otras.map(e => <span key={e.grupo} className="ci-pres">{e.nombre}</span>)}
                          {(i.opciones?.sin || []).map(x => <span key={x} className="ci-sin">SIN {x.toUpperCase()}</span>)}
                          {(i.opciones?.extras || []).map(e => <span key={e.nombre} className="ci-extra">+ {nombreExtra(e.nombre).toUpperCase()}</span>)}
                          {i.opciones?.llevar && !c.para_llevar && <span className="ci-llevar">🥡 PARA LLEVAR</span>}
                          {i.cambiado_en && i.cambio && <span className="ci-antes">{i.cambio}</span>}
                          {i.notas && <span className="ci-nota">{i.notas}</span>}
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>}
              {sumarBebidas(c.items).length > 0 && (
                <div className="comanda-bebidas">
                  <small>🥤 Bebidas</small>
                  {sumarBebidas(c.items).map(([b, n]) => <span key={b}><b>{n}</b> {b}</span>)}
                </div>
              )}
            </section>
          )
        })}
      </main>
      <aside className="cocina-cola" ref={cola}>
        <h3 className="cola-titulo">{resto.length ? `Siguen (${resto.length})` : 'No hay más pedidos en espera'}</h3>
        <div className="cola-lista">{resto.map(pedidoCola)}</div>
      </aside>
      </>}
      </div>
    </div>
  )
}
