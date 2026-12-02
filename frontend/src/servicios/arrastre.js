// Arrastrar y soltar con el dedo (mantener presionado 250 ms) o el mouse.
// Las zonas donde se puede soltar llevan el atributo data-soltar="<valor>".
import { useEffect, useRef, useState } from 'react'

export function useArrastre(alSoltar) {
  const [fantasma, setFantasma] = useState(null)
  const s = useRef(null)
  const ultimo = useRef(0)
  const cb = useRef(alSoltar)
  cb.current = alSoltar
  const activarRef = useRef(null)

  useEffect(() => {
    const zona = (x, y) => document.elementFromPoint(x, y)?.closest('[data-soltar]')?.getAttribute('data-soltar') || null
    const pintar = () => {
      const x = s.current
      setFantasma(x?.activo ? { etiqueta: x.etiqueta, color: x.color, x: x.x, y: x.y, sobre: x.sobre, dato: x.dato } : null)
    }
    const fin = () => { if (s.current) clearTimeout(s.current.timer); s.current = null; pintar() }
    const activar = () => {
      const x = s.current
      if (!x) return
      x.activo = true
      x.sobre = zona(x.x, x.y)
      navigator.vibrate?.(12)
      pintar()
    }
    activarRef.current = activar
    const mover = e => {
      const x = s.current
      if (!x || e.pointerId !== x.id) return
      x.x = e.clientX; x.y = e.clientY
      if (!x.activo) {
        const d = Math.hypot(x.x - x.x0, x.y - x.y0)
        // Con el dedo, moverse antes de tiempo es desplazar la pantalla.
        if (x.tactil) { if (d > 10) fin() } else if (d > 6) activar()
        return
      }
      x.sobre = zona(x.x, x.y)
      pintar()
    }
    const soltar = e => {
      const x = s.current
      if (!x || e.pointerId !== x.id) return
      if (x.activo) {
        ultimo.current = Date.now()
        if (x.sobre) cb.current(x.dato, x.sobre)
      }
      fin()
    }
    // Mientras se arrastra, el dedo no desplaza la página.
    const tocar = e => { if (s.current?.activo) e.preventDefault() }
    // Cerca de los bordes la página se desplaza sola.
    const intervalo = setInterval(() => {
      const x = s.current
      if (!x?.activo) return
      if (x.y < 70) window.scrollBy(0, -10)
      else if (x.y > window.innerHeight - 120) window.scrollBy(0, 10)
      else return
      x.sobre = zona(x.x, x.y)
      pintar()
    }, 16)
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', fin)
    window.addEventListener('touchmove', tocar, { passive: false })
    return () => {
      clearInterval(intervalo)
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      window.removeEventListener('pointercancel', fin)
      window.removeEventListener('touchmove', tocar)
    }
  }, [])

  const tomar = (dato, etiqueta, color) => ({
    onPointerDown: e => {
      if (e.button > 0) return
      const tactil = e.pointerType !== 'mouse'
      s.current = { id: e.pointerId, dato, etiqueta, color, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, tactil, activo: false }
      if (tactil) s.current.timer = setTimeout(() => activarRef.current(), 250)
    },
    onContextMenu: e => e.preventDefault(),
  })
  const fueArrastre = () => Date.now() - ultimo.current < 350
  return { fantasma, tomar, fueArrastre }
}

