// Consulta seguida de pedidos por QR y llamados de mesas (para la insignia
// de la barra de navegación y el tablero de Pedidos).
import { useEffect, useRef, useState } from 'react'
import { pedir } from './api'

export function useSondeo(ruta, cadaMs) {
  const [datos, setDatos] = useState(null)
  const vivo = useRef(true)
  useEffect(() => {
    vivo.current = true
    if (!ruta) return
    let t
    const traer = async () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        try { const d = await pedir('GET', ruta); if (vivo.current) setDatos(d) } catch {}
      }
      t = setTimeout(traer, cadaMs)
    }
    traer()
    const alVolver = () => { clearTimeout(t); traer() }
    document.addEventListener('visibilitychange', alVolver)
    return () => { vivo.current = false; clearTimeout(t); document.removeEventListener('visibilitychange', alVolver) }
  }, [ruta, cadaMs])
  const recargar = async () => { try { setDatos(await pedir('GET', ruta)) } catch {} }
  return { datos, recargar }
}

// Un "ding" corto cuando llega algo nuevo (si el celular lo permite).
export function avisarNuevo() {
  try { navigator.vibrate?.([80, 60, 80]) } catch {}
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.value = 880; o.connect(g); g.connect(ctx.destination)
    g.gain.setValueAtTime(0.15, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4)
    o.start(); o.stop(ctx.currentTime + 0.4)
  } catch {}
}
