// Timbre de la cocina. Se usa un <audio> con un sonido armado aquí mismo (no
// Web Audio): en iPhone el <audio> suena aunque el celular esté en silencio y
// sigue funcionando después de desbloquearlo con el primer toque.
let audio = null
let listo = false

function armarTimbre() {
  const tasa = 22050, dur = 1.6
  const n = Math.floor(tasa * dur)
  const datos = new Int16Array(n)
  // Tres campanazos: ding-ding-dong
  const notas = [[0, 1318.5], [0.22, 1568], [0.5, 1046.5]]
  for (let i = 0; i < n; i++) {
    const t = i / tasa
    let v = 0
    for (const [ini, f] of notas) {
      if (t < ini) continue
      const x = t - ini
      const env = Math.exp(-x * 4.2) * Math.min(1, x * 200)
      v += env * (Math.sin(2 * Math.PI * f * x) * 0.7 + Math.sin(2 * Math.PI * f * 2.01 * x) * 0.2 + Math.sin(2 * Math.PI * f * 3 * x) * 0.08)
    }
    datos[i] = Math.max(-1, Math.min(1, v * 0.55)) * 32767
  }
  const buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf)
  const txt = (o, s) => [...s].forEach((c, k) => d.setUint8(o + k, c.charCodeAt(0)))
  txt(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); txt(8, 'WAVE'); txt(12, 'fmt ')
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true)
  d.setUint32(24, tasa, true); d.setUint32(28, tasa * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true)
  txt(36, 'data'); d.setUint32(40, n * 2, true)
  new Int16Array(buf, 44).set(datos)
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
}

function elemento() {
  if (!audio) { audio = new Audio(armarTimbre()); audio.preload = 'auto' }
  return audio
}

// Llamarlo dentro de un toque (el navegador solo deja sonar después de uno).
export async function desbloquearSonido() {
  const a = elemento()
  try {
    a.muted = true; a.currentTime = 0
    await a.play(); a.pause(); a.currentTime = 0; a.muted = false
    listo = true
  } catch { listo = false }
  return listo
}

// true si sonó; false si el navegador lo bloqueó (falta un toque).
export async function sonarTimbre() {
  const a = elemento()
  try {
    a.muted = false; a.volume = 1; a.currentTime = 0
    await a.play()
    listo = true
  } catch { listo = false }
  try { navigator.vibrate?.([200, 100, 200]) } catch {}
  return listo
}

export const sonidoListo = () => listo
