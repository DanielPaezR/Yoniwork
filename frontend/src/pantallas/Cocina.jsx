// Pantalla de la cocina: se abre con el enlace secreto (/k/…) en cualquier
// celular viejo, tableta o televisor, sin usuario ni clave. Letra grande, un
// cuadro por comanda, y un toque para marcar lo que ya salió.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Check, Undo2, Volume2, VolumeX, ZoomIn, ZoomOut, Maximize } from 'lucide-react'
import { textoOpciones } from '../servicios/platos'

async function api(metodo, ruta, cuerpo) {
  const r = await fetch('/api/publico' + ruta, {
    method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined, cache: 'no-store',
  }).catch(() => { throw new Error('Sin conexión') })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(d.error || 'Algo salió mal'), { estado: r.status })
  return d
}

const leer = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const guardar = (k, v) => { try { localStorage.setItem(k, v) } catch {} }

function sonar() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    ;[0, 0.25, 0.5].forEach((t, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.frequency.value = i === 2 ? 1175 : 880
      o.connect(g); g.connect(ctx.destination)
      g.gain.setValueAtTime(0.25, ctx.currentTime + t)
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.22)
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.23)
    })
  } catch {}
}

export default function Cocina() {
  const { token } = useParams()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [sinSenal, setSinSenal] = useState(false)
  const [desfase, setDesfase] = useState(0) // reloj del servidor menos el del aparato
  const [, setTic] = useState(0)
  const [letra, setLetra] = useState(() => Number(leer('cocina_letra', 1)) || 1)
  const [sonido, setSonido] = useState(() => leer('cocina_sonido', '1') === '1')
  const [empezado, setEmpezado] = useState(false)
  const [ocupado, setOcupado] = useState({})
  const vistos = useRef(null)
  const bloqueo = useRef(null)

  const cargar = useCallback(async () => {
    try {
      const d = await api('GET', `/cocina/${token}`)
      setDesfase(new Date(d.ahora) - Date.now())
      setDatos(d); setError(''); setSinSenal(false)
    } catch (e) {
      if (e.estado === 404) setError(e.message)
      else setSinSenal(true)
    }
  }, [token])

  useEffect(() => {
    cargar()
    const t = setInterval(cargar, 5000)
    const r = setInterval(() => setTic(x => x + 1), 30000)
    return () => { clearInterval(t); clearInterval(r) }
  }, [cargar])

  // Suena cuando entra una comanda nueva.
  useEffect(() => {
    if (!datos) return
    const claves = new Set(datos.comandas.filter(c => !c.listo).map(c => c.clave + ':' + c.items.length))
    if (vistos.current && sonido && [...claves].some(k => !vistos.current.has(k))) sonar()
    vistos.current = claves
  }, [datos, sonido])

  // Que la pantalla no se apague mientras está abierta.
  useEffect(() => {
    if (!empezado) return
    const pedirBloqueo = async () => { try { bloqueo.current = await navigator.wakeLock?.request('screen') } catch {} }
    pedirBloqueo()
    const alVolver = () => document.visibilityState === 'visible' && pedirBloqueo()
    document.addEventListener('visibilitychange', alVolver)
    return () => { document.removeEventListener('visibilitychange', alVolver); bloqueo.current?.release?.() }
  }, [empezado])

  useEffect(() => { document.title = datos ? `Cocina · ${datos.negocio.nombre}` : 'Cocina' }, [datos])

  async function accion(clave, fn) {
    setOcupado(o => ({ ...o, [clave]: true }))
    try { await fn() } catch (e) { alert(e.message === 'Sin conexión' ? 'No hay señal. Intenta otra vez.' : e.message) }
    await cargar()
    setOcupado(o => ({ ...o, [clave]: false }))
  }
  const marcar = (item, estado) => accion('i' + item.id, () => api('POST', `/cocina/${token}/items/${item.id}`, { estado }))
  const todoListo = c => accion(c.clave, () => api('POST', `/cocina/${token}/comandas/${c.clave}/listo`))
  const deshacer = c => accion(c.clave, async () => { for (const i of c.items) await api('POST', `/cocina/${token}/items/${i.id}`, { estado: 'pendiente' }) })

  const cambiarLetra = d => { const v = Math.min(1.8, Math.max(0.7, Math.round((letra + d) * 10) / 10)); setLetra(v); guardar('cocina_letra', v) }
  const cambiarSonido = () => { const v = !sonido; setSonido(v); guardar('cocina_sonido', v ? '1' : '0'); if (v) sonar() }
  const pantallaCompleta = () => { try { document.documentElement.requestFullscreen?.() } catch {} }

  if (error) return <div className="cocina cocina-error"><h1>😕</h1><p>{error}</p></div>
  if (!datos) return <div className="cocina cocina-error"><p>Cargando la cocina…</p></div>

  const minutos = f => Math.max(0, Math.floor((Date.now() + desfase - new Date(f)) / 60000))
  const pendientes = datos.comandas.filter(c => !c.listo)
  const listas = datos.comandas.filter(c => c.listo).slice(-6).reverse()

  return (
    <div className="cocina" style={{ '--letra': letra }}>
      {!empezado && (
        <button className="cocina-empezar" onClick={() => { setEmpezado(true); if (sonido) sonar() }}>
          <strong>👩‍🍳 Cocina · {datos.negocio.nombre}</strong>
          <span>Toca para empezar</span>
          <small>Así suena cuando llega un pedido y la pantalla no se apaga.</small>
        </button>
      )}
      <header className="cocina-cabecera">
        <strong>{datos.negocio.nombre}</strong>
        <span className="cocina-cuenta">{pendientes.length ? `${pendientes.length} por preparar` : 'Todo al día'}</span>
        {sinSenal && <span className="cocina-sin-senal">Sin señal…</span>}
        <span className="crece" />
        <button onClick={() => cambiarLetra(-0.1)} aria-label="Letra más pequeña"><ZoomOut size={20} /></button>
        <button onClick={() => cambiarLetra(0.1)} aria-label="Letra más grande"><ZoomIn size={20} /></button>
        <button onClick={cambiarSonido} aria-label={sonido ? 'Silenciar' : 'Activar sonido'}>{sonido ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
        <button onClick={pantallaCompleta} aria-label="Pantalla completa"><Maximize size={20} /></button>
      </header>

      {pendientes.length === 0 && <div className="cocina-vacia">Sin pedidos por ahora 🙌</div>}

      <main className="cocina-comandas">
        {pendientes.map(c => {
          const m = minutos(c.creado_en)
          return (
            <section key={c.clave} className={`comanda ${m >= 25 ? 'tarde' : m >= 15 ? 'demora' : ''}`}>
              <div className="comanda-cabeza">
                <strong>{c.domicilio ? `🛵 ${c.nombre || 'Domicilio'}` : c.mesa ? (/^\d+$/.test(c.mesa) ? `Mesa ${c.mesa}` : c.mesa) : c.nombre || 'Para llevar'}</strong>
                <span>{c.numero ? `#${c.numero}` : ''}{c.origen === 'qr' ? ' · QR' : ''}</span>
                <span className="comanda-min">{m} min</span>
              </div>
              {c.zona && <small className="comanda-zona">{c.zona}</small>}
              <ul>
                {c.items.map(i => {
                  const listo = i.estado === 'listo'
                  return (
                    <li key={i.id}>
                      <button className={`comanda-item ${listo ? 'listo' : ''}`} disabled={ocupado['i' + i.id]}
                        onClick={() => marcar(i, listo ? 'pendiente' : 'listo')}>
                        <b className="ci-cant">{i.cantidad}</b>
                        <span className="ci-texto">
                          <span className="ci-nombre">{i.nombre}{i.puesto ? <small> · P{i.puesto}</small> : null}{i.cambiado_en && <em className="ci-cambio">CAMBIÓ</em>}</span>
                          {i.opciones?.presentacion && <span className="ci-pres">{i.opciones.presentacion}</span>}
                          {(i.opciones?.sin || []).map(s => <span key={s} className="ci-sin">SIN {s.toUpperCase()}</span>)}
                          {(i.opciones?.extras || []).map(e => <span key={e.nombre} className="ci-extra">+ {e.nombre.toUpperCase()}</span>)}
                          {i.notas && <span className="ci-nota">{i.notas}</span>}
                        </span>
                        {listo && <Check className="ci-check" size={28} />}
                      </button>
                    </li>
                  )
                })}
              </ul>
              <button className="comanda-listo" disabled={ocupado[c.clave]} onClick={() => todoListo(c)}><Check size={22} /> Todo listo</button>
            </section>
          )
        })}
      </main>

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
