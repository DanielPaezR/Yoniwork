// Timbre de la cocina: un solo tono por pedido nuevo o cambio.
//
// Hay dos formas de sonar y se usa la que sirve en cada aparato:
//  - Web Audio (un oscilador): es lo que funciona en televisores, tabletas
//    Android y computadores. Muchos navegadores de TV no reproducen un
//    <audio> armado en el navegador, pero sí Web Audio.
//  - <audio> con un WAV armado aquí: en iPhone suena aunque el celular esté
//    en silencio (Web Audio no).
// Las dos se "desbloquean" con el primer toque (botón Empezar o Probar
// sonido): los navegadores no dejan sonar nada antes de que alguien toque.

const esIOS = typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

let ctx = null
let audio = null
let listo = false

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
  for (const [f, g] of [[1318.5, 0.6], [2650, 0.18], [3955, 0.07]]) {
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
  const tasa = 44100, dur = 1.1
  const n = Math.floor(tasa * dur)
  const datos = new Int16Array(n)
  const f = 1318.5
  for (let i = 0; i < n; i++) {
    const x = i / tasa
    const env = Math.exp(-x * 3.6) * Math.min(1, x * 200)
    const v = env * (Math.sin(2 * Math.PI * f * x) * 0.7 + Math.sin(2 * Math.PI * f * 2.01 * x) * 0.2 + Math.sin(2 * Math.PI * f * 3 * x) * 0.08)
    datos[i] = Math.max(-1, Math.min(1, v * 0.55)) * 32767
  }
  const buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf)
  const txt = (o, s) => [...s].forEach((ch, k) => d.setUint8(o + k, ch.charCodeAt(0)))
  txt(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); txt(8, 'WAVE'); txt(12, 'fmt ')
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true)
  d.setUint32(24, tasa, true); d.setUint32(28, tasa * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true)
  txt(36, 'data'); d.setUint32(40, n * 2, true)
  new Int16Array(buf, 44).set(datos)
  // data: en vez de blob: algunos navegadores de TV no abren blob: en <audio>.
  let bin = ''
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return 'data:audio/wav;base64,' + btoa(bin)
}

function elemento() {
  if (!audio) { audio = new Audio(armarWav()); audio.preload = 'auto' }
  return audio
}

const conTiempo = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), ms))])

// Llamarlo DENTRO del toque, sin esperar nada antes (si no, el navegador ya
// no lo cuenta como toque). Desbloquea las dos formas.
export function desbloquearSonido() {
  const c = contexto()
  if (c) {
    try {
      c.resume?.()
      // Un sonido vacío dentro del toque deja el audio habilitado.
      const b = c.createBuffer(1, 1, 22050)
      const s = c.createBufferSource()
      s.buffer = b; s.connect(c.destination); s.start(0)
    } catch {}
  }
  if (esIOS) {
    const a = elemento()
    try {
      a.muted = true; a.currentTime = 0
      const p = a.play()
      p?.then(() => { a.pause(); a.currentTime = 0; a.muted = false }).catch(() => { a.muted = false })
    } catch {}
  }
  return Promise.resolve(c ? c.state === 'running' || !!c.resume : esIOS)
}

async function conWebAudio() {
  const c = contexto()
  if (!c) return false
  try {
    if (c.state !== 'running') await conTiempo(c.resume(), 800)
  } catch {}
  if (c.state !== 'running') return false
  tonoWebAudio(c)
  return true
}

async function conAudio() {
  const a = elemento()
  try {
    a.muted = false; a.volume = 1; a.currentTime = 0
    await conTiempo(a.play(), 1500)
    return true
  } catch { return false }
}

// true si sonó; false si el navegador lo bloqueó (falta un toque).
export async function sonarTimbre() {
  listo = esIOS ? (await conAudio()) || (await conWebAudio()) : (await conWebAudio()) || (await conAudio())
  try { navigator.vibrate?.(200) } catch {}
  return listo
}

export const sonidoListo = () => listo
export const estadoAudio = () => ctx?.state || (esIOS ? 'ios' : 'sin-webaudio')
