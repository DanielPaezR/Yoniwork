// Pantalla de la cocina: se abre con el código corto (/c/abc234) o el enlace
// largo de antes (/k/…) en cualquier celular viejo, tableta o televisor, sin
// usuario ni clave. Letra grande, un cuadro por comanda, y un toque para marcar
// lo que ya salió. Se sirve como página aparte (cocina.html, ver cocina.jsx)
// para que cargue liviana: sin el resto de la app ni el service worker.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Undo2, Volume2, VolumeX, ZoomIn, ZoomOut, Maximize, BellRing, Bike, QrCode, UserRound, Pencil } from 'lucide-react'
import { desbloquearSonido, sonarTimbre, probarModo, elegirModo, modoSonido, diagnostico, MODOS } from '../servicios/sonido'
import { textoOpciones } from '../servicios/platos'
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

const leer = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const guardar = (k, v) => { try { localStorage.setItem(k, v) } catch {} }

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
  const [conResumen, setConResumen] = useState(() => leer('cocina_lista', '1') === '1')
  const [ocupado, setOcupado] = useState({})
  const vistos = useRef(null)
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

  // Cada tarjeta va del alto de la pantalla: si los platos no caben, se le
  // suman columnas (más ancha) hasta que se vea todo. Solo se mide cuando
  // cambian los pedidos, la letra o el tamaño de la pantalla.
  // Además, solo se muestran las tarjetas que caben completas: las demás
  // quedan para la página siguiente (flechas ◀ ▶ abajo).
  const fila = useRef(null)
  const [desde, setDesde] = useState(0) // primer pedido que se muestra
  const [caben, setCaben] = useState(0) // cuántos caben completos desde ahí
  const acomodar = useCallback(() => {
    const f = fila.current
    if (!f) return
    const estilo = getComputedStyle(f)
    f.style.setProperty('--alto', `${f.clientHeight - parseFloat(estilo.paddingTop) - parseFloat(estilo.paddingBottom)}px`)
    const tarjetas = [...f.children]
    for (const s of tarjetas) {
      s.style.display = ''
      const ul = s.querySelector('ul')
      if (!ul) continue
      let c = 1
      s.style.setProperty('--cols', c)
      while (c < 4 && (ul.scrollWidth > ul.clientWidth + 1 || ul.scrollHeight > ul.clientHeight + 1)) s.style.setProperty('--cols', ++c)
    }
    const limite = f.getBoundingClientRect().bottom - parseFloat(estilo.paddingBottom) + 2
    let n = 0, cortar = false
    for (const s of tarjetas) {
      if (!cortar && (n === 0 || s.getBoundingClientRect().bottom <= limite)) n++
      else { cortar = true; s.style.display = 'none' }
    }
    setCaben(n)
  }, [])
  useLayoutEffect(acomodar, [datos, letra, ocultas, nuevas, cambios, error, conResumen, desde, acomodar])
  useEffect(() => {
    addEventListener('resize', acomodar)
    return () => removeEventListener('resize', acomodar)
  }, [acomodar])

  useEffect(() => { document.title = datos ? `Cocina · ${datos.negocio.nombre}` : 'Cocina' }, [datos])

  async function accion(clave, fn) {
    setOcupado(o => ({ ...o, [clave]: true }))
    try { await fn() } catch (e) { alert(e.message === 'Sin conexión' ? 'No hay señal. Intenta otra vez.' : e.message) }
    await cargar()
    setOcupado(o => ({ ...o, [clave]: false }))
  }
  const marcar = (item, estado) => accion('i' + item.id, () => api('POST', `/cocina/${token}/items/${item.id}`, { estado }))
  const todoListo = c => accion(c.clave, () => api('POST', `/cocina/${token}/comandas/${c.clave}/listo`))
  const deshacer = c => accion(c.clave, async () => { for (const i of c.items.filter(x => x.estado !== 'anulado')) await api('POST', `/cocina/${token}/items/${i.id}`, { estado: 'pendiente' }) })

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
  const listas = datos.comandas.filter(c => c.listo).slice(-6).reverse()
  const tarde = pendientes.filter(c => !c.cancelada && minutos(c.creado_en) >= 25).length
  // Lista lateral: cada pedido en corto (solo nombres de los platos) para ver
  // desde que entra qué hay que ir adelantando. Arriba, lo urgente: los
  // domicilios y los pedidos con pescado.
  const porHacer = c => c.items.filter(i => i.estado === 'pendiente')
  const urgente = c => !c.cancelada && (c.domicilio || porHacer(c).some(esPescado))
  const enCorto = pendientes.filter(c => !c.cancelada && porHacer(c).length)
  const primero = enCorto.filter(urgente)
  const demas = enCorto.filter(c => !urgente(c))
  const tiempo = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
  // Platos iguales del mismo pedido en un solo renglón (5 Sancocho).
  const juntar = items => [...items.reduce((m, i) => {
    const x = m.get(i.nombre) || { nombre: i.nombre, cantidad: 0, pescado: false }
    x.cantidad += i.cantidad; x.pescado ||= esPescado(i)
    return m.set(i.nombre, x)
  }, new Map()).values()]
  const inicio = Math.min(desde, Math.max(0, pendientes.length - 1))
  const verPedido = clave => {
    const i = pendientes.findIndex(c => c.clave === clave)
    if (i >= 0 && (i < inicio || i >= inicio + caben)) setDesde(i)
    setTimeout(() => {
      const t = fila.current?.querySelector(`[data-clave="${clave}"]`)
      if (t) { t.classList.remove('senalada'); void t.offsetWidth; t.classList.add('senalada') }
    }, 60)
  }
  const pedidoCorto = c => (
    <button key={c.clave} className={`lc-pedido ${c.domicilio ? 'domicilio' : ''} ${minutos(c.creado_en) >= 25 ? 'tarde' : minutos(c.creado_en) >= 15 ? 'demora' : ''}`} onClick={() => verPedido(c.clave)}>
      <span className="lc-cabeza"><b>{c.domicilio ? '🛵 ' : ''}{nombreDe(c)}</b><small>{tiempo(minutos(c.creado_en))}</small></span>
      {juntar(porHacer(c)).map(i => (
        <span key={i.nombre} className={`lc-plato ${i.pescado ? 'pescado' : ''}`}>
          <b>{i.cantidad}</b> {i.pescado ? '🐟 ' : ''}{i.nombre}
        </span>
      ))}
    </button>
  )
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
          <span className="cocina-reloj">{new Date(Date.now() + desfase).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}</span>
        </div>
        <span className="cocina-contador">{pendientes.length}<small>{pendientes.length === 1 ? 'pedido' : 'pedidos'}</small></span>
        {tarde > 0 && <span className="cocina-contador rojo">{tarde}<small>tarde</small></span>}
        {sinSenal && <span className="cocina-sin-senal">Sin señal…</span>}
        <span className="crece" />
        <button onClick={() => cambiarLetra(-0.1)} aria-label="Letra más pequeña"><ZoomOut size={20} /></button>
        <button onClick={() => cambiarLetra(0.1)} aria-label="Letra más grande"><ZoomIn size={20} /></button>
        <button onClick={cambiarSonido} aria-label={sonido ? 'Silenciar' : 'Activar sonido'}>{sonido ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
        <button className={`cocina-probar ${conResumen ? 'activo' : ''}`} onClick={() => { const v = !conResumen; setConResumen(v); guardar('cocina_lista', v ? '1' : '0') }}>Lista</button>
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
      {nuevas.length > 0 && (
        <button className="cocina-aviso" onClick={() => visto()}>
          <BellRing size={24} className="campana" />
          <span>¡Pedido nuevo! {nuevas.map(k => pendientes.find(c => c.clave === k)).filter(Boolean).map(nombreDe).join(' · ')}</span>
          <small>Toca para ocultar</small>
        </button>
      )}
      {cambios.filter(k => !nuevas.includes(k)).length > 0 && (
        <button className="cocina-aviso cambio" onClick={() => visto()}>
          <Pencil size={24} className="campana" />
          <span>¡Cambiaron un pedido! {cambios.filter(k => !nuevas.includes(k)).map(k => pendientes.find(c => c.clave === k)).filter(Boolean).map(nombreDe).join(' · ')}</span>
          <small>Toca para ocultar</small>
        </button>
      )}

      <div className="cocina-cuerpo">
      {conResumen && enCorto.length > 0 && (
        <aside className="cocina-lateral">
          {primero.length > 0 && <>
            <h3 className="lc-titulo urgente">⚡ Adelantar primero</h3>
            {primero.map(pedidoCorto)}
          </>}
          {demas.length > 0 && <>
            <h3 className="lc-titulo">{primero.length ? 'Los demás' : 'Pedidos'} ({demas.length})</h3>
            {demas.map(pedidoCorto)}
          </>}
        </aside>
      )}
      {pendientes.length === 0 && <div className="cocina-vacia"><span>🍳</span>Sin pedidos por ahora<small>Cuando llegue uno suena el timbre</small></div>}

      <div className="cocina-derecha">
      <main className="cocina-comandas" ref={fila}>
        {pendientes.slice(inicio).map(c => {
          const m = minutos(c.creado_en)
          const hechos = c.items.filter(i => i.estado === 'listo').length
          const vivos = x => x.items.filter(i => i.estado !== 'anulado')
          const Icono = c.domicilio ? Bike : c.origen === 'qr' ? QrCode : UserRound
          return (
            <section key={c.clave} data-clave={c.clave} onClick={() => (nuevas.includes(c.clave) || cambios.includes(c.clave)) && visto(c.clave)}
              className={`comanda ${c.cancelada ? 'cancelada' : m >= 25 ? 'tarde' : m >= 15 ? 'demora' : ''} ${nuevas.includes(c.clave) ? 'nueva' : ''} ${cambios.includes(c.clave) ? 'cambiada' : ''} ${c.domicilio ? 'domicilio' : ''}`}>
              <div className="comanda-cabeza">
                <Icono size={16} className="comanda-icono" />
                <div className="crece">
                  <strong>{nombreDe(c)}</strong>
                  <small>{[c.numero && `Comanda #${c.numero}`, c.domicilio ? 'Domicilio' : c.origen === 'qr' ? 'Pedido por QR' : null, c.zona].filter(Boolean).join(' · ')}</small>
                </div>
                <span className="comanda-min">{m < 60 ? <><b>{m}</b> min</> : <><b>{Math.floor(m / 60)}</b> h {m % 60 ? `${m % 60} min` : ''}</>}</span>
              </div>
              {nuevas.includes(c.clave) ? <span className="comanda-nueva">NUEVO</span> : cambios.includes(c.clave) && <span className="comanda-nueva cambio">CAMBIÓ</span>}
              {c.para_llevar && !c.cancelada && <div className="comanda-llevar">{c.domicilio ? (c.recogen ? '🛍️ EMPACAR · LO RECOGEN' : '🛵 EMPACAR PARA DOMICILIO') : '🥡 TODO PARA LLEVAR'}</div>}
              {c.cancelada && <div className="comanda-llevar cancelada">✕ CANCELARON ESTE PEDIDO</div>}
              <div className="comanda-avance"><i style={{ width: `${(hechos / Math.max(1, vivos(c).length)) * 100}%` }} /></div>
              <ul>
                {c.items.map(i => {
                  const listo = i.estado === 'listo'
                  if (i.estado === 'anulado') return (
                    <li key={i.id}><div className="comanda-item anulado"><b className="ci-cant">{i.cantidad}</b>
                      <span className="ci-texto"><span className="ci-nombre">{i.nombre}</span><span className="ci-quitado">QUITARON ESTE PLATO</span></span></div></li>
                  )
                  return (
                    <li key={i.id}>
                      <button className={`comanda-item ${listo ? 'listo' : ''} ${esPescado(i) ? 'pescado' : ''}`} disabled={ocupado['i' + i.id]}
                        onClick={() => marcar(i, listo ? 'pendiente' : 'listo')}>
                        <b className="ci-cant">{i.cantidad}</b>
                        <span className="ci-texto">
                          <span className="ci-nombre">{esPescado(i) ? '🐟 ' : ''}{i.nombre}{i.puesto ? <small> · P{i.puesto}</small> : null}{i.cambiado_en && <em className="ci-cambio">CAMBIÓ</em>}</span>
                          {i.opciones?.presentacion && <span className="ci-pres">{i.opciones.presentacion}</span>}
                          {(i.opciones?.elegidas || []).map(e => <span key={e.grupo} className="ci-pres">{e.nombre}</span>)}
                          {(i.opciones?.sin || []).map(s => <span key={s} className="ci-sin">SIN {s.toUpperCase()}</span>)}
                          {(i.opciones?.extras || []).map(e => <span key={e.nombre} className="ci-extra">+ {e.nombre.toUpperCase()}</span>)}
                          {i.opciones?.bebida && <span className="ci-bebida">🥤 {i.opciones.bebida}</span>}
                          {i.opciones?.llevar && !c.para_llevar && <span className="ci-llevar">🥡 PARA LLEVAR</span>}
                          {i.cambiado_en && i.cambio && <span className="ci-antes">{i.cambio}</span>}
                          {i.notas && <span className="ci-nota">{i.notas}</span>}
                        </span>
                        {listo && <Check className="ci-check" size={28} />}
                      </button>
                    </li>
                  )
                })}
              </ul>
              {c.cancelada
                ? <button className="comanda-listo" onClick={() => setOcultas(o => [...o, c.clave])}>Entendido, quitar</button>
                : <button className="comanda-listo" disabled={ocupado[c.clave]} onClick={() => todoListo(c)}><Check size={22} /> Todo listo {hechos > 0 && hechos < vivos(c).length ? `(${hechos}/${vivos(c).length})` : ''}</button>}
            </section>
          )
        })}
      </main>
      {(inicio > 0 || inicio + caben < pendientes.length) && (
        <div className="cocina-paginas">
          <button disabled={inicio === 0} onClick={() => setDesde(Math.max(0, inicio - Math.max(1, caben)))}>◀ Anteriores</button>
          <span>Pedidos {inicio + 1}–{inicio + caben} de {pendientes.length}</span>
          <button disabled={inicio + caben >= pendientes.length} onClick={() => setDesde(inicio + caben)}>Siguientes ▶</button>
        </div>
      )}
      </div>
      </div>

      {listas.length > 0 && (
        <footer className="cocina-listas">
          <span>Ya salieron:</span>
          {listas.map(c => (
            <button key={c.clave} disabled={ocupado[c.clave]} onClick={() => confirm(`¿Devolver ${c.mesa ? 'la mesa ' + c.mesa : 'este pedido'} a "por preparar"?`) && deshacer(c)}
              title={c.items.map(i => `${i.cantidad}× ${i.nombre} ${textoOpciones(i.opciones)}`).join('\n')}>
              {c.domicilio ? `🛵 ${c.nombre || ''}` : c.mesa || c.nombre || 'Pedido'}{c.numero ? ` #${c.numero}` : ''} <Undo2 size={14} />
            </button>
          ))}
        </footer>
      )}
    </div>
  )
}
