// Timbre de la cocina: un solo tono por pedido nuevo o cambio.
//
// Cada aparato suena distinto (TV, cajita Android, emulador, iPhone), así
// que hay tres formas de sonar y en la cocina se puede elegir la que sí se
// oye (botón "Probar sonido"). La elección queda guardada en ese aparato.
//  - archivo: el reproductor del navegador con /timbre.mp3. Es lo más
//    compatible (es lo mismo que un video o una canción).
//  - webaudio: un oscilador del navegador. En algunos emuladores y TV el
//    navegador dice que "sonó" pero no sale nada por el parlante.
//  - wav: el mismo tono armado dentro del navegador (sirve sin conexión).
// Todas se "desbloquean" con el primer toque (Empezar o Probar sonido):
// los navegadores no dejan sonar nada antes de que alguien toque.

const CLAVE_MODO = 'cocina_modo_sonido'
export const MODOS = [
  ['archivo', 'Sonido 1'],
  ['webaudio', 'Sonido 2'],
  ['wav', 'Sonido 3'],
]

const leerModo = () => { try { return localStorage.getItem(CLAVE_MODO) || 'auto' } catch { return 'auto' } }
export const modoSonido = leerModo
export function elegirModo(m) { try { localStorage.setItem(CLAVE_MODO, m) } catch {} }

let ctx = null
const audios = {}
let listo = false
const ultimo = {} // diagnóstico: modo → 'ok' | mensaje de error

function contexto() {
  if (ctx) return ctx
  const C = window.AudioContext || window.webkitAudioContext
  if (!C) return null
  try { ctx = new C() } catch { ctx = null }
  return ctx
}

// Tono de campana con Web Audio (fundamental + dos armónicos que se apagan).
function tonoWebAudio(c) {
  const t = c.currentTime + 0.03
  const salida = c.createGain()
  salida.gain.value = 0.9
  salida.connect(c.destination)
  for (const [f, g] of [[880, 0.6], [1760.5, 0.25], [2642, 0.12]]) {
    const o = c.createOscillator()
    const a = c.createGain()
    o.type = 'sine'
    o.frequency.value = f
    a.gain.setValueAtTime(0.0001, t)
    a.gain.exponentialRampToValueAtTime(g, t + 0.01)
    a.gain.exponentialRampToValueAtTime(0.0001, t + 1.2)
    o.connect(a)
    a.connect(salida)
    o.start(t)
    o.stop(t + 1.3)
  }
}

function armarWav() {
  const tasa = 44100, dur = 1.2
  const n = Math.floor(tasa * dur)
  const datos = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    const x = i / tasa
    const env = Math.exp(-x * 3.2) * Math.min(1, x * 200)
    const v = env * (Math.sin(2 * Math.PI * 880 * x) * 0.62 + Math.sin(2 * Math.PI * 1760.5 * x) * 0.25 + Math.sin(2 * Math.PI * 2642 * x) * 0.12)
    datos[i] = Math.max(-1, Math.min(1, v * 0.95)) * 32767
  }
  const buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf)
  const txt = (o, s) => [...s].forEach((ch, k) => d.setUint8(o + k, ch.charCodeAt(0)))
  txt(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); txt(8, 'WAVE'); txt(12, 'fmt ')
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true)
  d.setUint32(24, tasa, true); d.setUint32(28, tasa * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true)
  txt(36, 'data'); d.setUint32(40, n * 2, true)
  new Int16Array(buf, 44).set(datos)
  let bin = ''
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return 'data:audio/wav;base64,' + btoa(bin)
}

function elemento(modo) {
  if (!audios[modo]) {
    const a = new Audio(modo === 'archivo' ? '/timbre.mp3' : armarWav())
    a.preload = 'auto'
    try { a.load() } catch {}
    audios[modo] = a
  }
  return audios[modo]
}

const conTiempo = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('no respondió')), ms))])

// Llamarlo DENTRO del toque, sin esperar nada antes (si no, el navegador ya
// no lo cuenta como toque). Desbloquea las tres formas.
export function desbloquearSonido() {
  const c = contexto()
  if (c) {
    try {
      c.resume?.()
      const b = c.createBuffer(1, 1, 22050)
      const s = c.createBufferSource()
      s.buffer = b; s.connect(c.destination); s.start(0)
    } catch {}
  }
  for (const m of ['archivo', 'wav']) {
    const a = elemento(m)
    // Solo la primera vez, y sin tocarlo si ya está sonando de verdad
    // (si no, la pausa corta el timbre que se acaba de pedir).
    if (a.dataset.desbloqueado || !a.paused) continue
    a.dataset.desbloqueado = '1'
    try {
      a.muted = true
      const p = a.play()
      p?.then(() => { if (a.muted) { a.pause(); a.currentTime = 0; a.muted = false } }).catch(() => { a.muted = false })
    } catch { a.muted = false }
  }
}

async function conWebAudio() {
  const c = contexto()
  if (!c) { ultimo.webaudio = 'este navegador no tiene Web Audio'; return false }
  try { if (c.state !== 'running') await conTiempo(c.resume(), 800) } catch {}
  if (c.state !== 'running') { ultimo.webaudio = `bloqueado (${c.state})`; return false }
  tonoWebAudio(c)
  ultimo.webaudio = 'ok'
  return true
}

async function conAudio(modo) {
  const a = elemento(modo)
  try {
    a.muted = false; a.volume = 1; a.currentTime = 0
    await conTiempo(a.play(), 2500)
    ultimo[modo] = 'ok'
    return true
  } catch (e) {
    ultimo[modo] = e?.name === 'NotAllowedError' ? 'bloqueado (falta un toque)' : (e?.name || e?.message || 'error')
    return false
  }
}

const tocar = m => (m === 'webaudio' ? conWebAudio() : conAudio(m))

// Suena con un modo puntual (para las pruebas). true si el navegador dijo que sonó.
export const probarModo = m => tocar(m)

// true si sonó; false si el navegador lo bloqueó (falta un toque).
export async function sonarTimbre() {
  const modo = leerModo()
  const orden = modo === 'auto' ? ['archivo', 'webaudio', 'wav'] : [modo, ...MODOS.map(x => x[0]).filter(x => x !== modo)]
  listo = false
  // Con un modo elegido solo se cae al siguiente si ese falla de verdad.
  for (const m of orden) if (await tocar(m)) { listo = true; break }
  try { navigator.vibrate?.(200) } catch {}
  return listo
}

export const sonidoListo = () => listo

// Datos para el panel de prueba (si nada suena, esto ayuda a saber por qué).
export function diagnostico() {
  const c = ctx
  return {
    navegador: navigator.userAgent,
    webaudio: c ? `${c.state} · ${c.sampleRate} Hz` : (window.AudioContext || window.webkitAudioContext ? 'sin usar' : 'no existe'),
    mp3: elemento('archivo').canPlayType('audio/mpeg') || 'no',
    resultados: { ...ultimo },
    modo: leerModo(),
  }
}
