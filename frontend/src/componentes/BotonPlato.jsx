// Botón de un plato para anotar rápido. Sin anotar es un solo botón; con uno
// o más se parte en dos: la mitad izquierda quita uno y la derecha pone otro.
import { Minus, Plus } from 'lucide-react'

export default function BotonPlato({ nombre, detalle, n, elegido, alPoner, alQuitar }) {
  if (!n) {
    return (
      <button className={`hoy-btn ${elegido ? 'elegido' : ''}`} aria-pressed={!!elegido} onClick={alPoner}>
        {nombre}{detalle && <small>{detalle}</small>}
      </button>
    )
  }
  return (
    <div className={`hoy-btn con partido ${elegido ? 'elegido' : ''}`} role="group" aria-label={`${nombre}: ${n}`}>
      <span className="partido-nombre">{nombre}</span>
      <button className="partido-menos" aria-label={`Quitar ${nombre}`} onClick={alQuitar}><Minus size={20} strokeWidth={3} /></button>
      <button className="partido-mas" aria-label={`Otro ${nombre}`} onClick={alPoner}><Plus size={20} strokeWidth={3} /></button>
      <b className="partido-n" aria-live="polite">{n}</b>
    </div>
  )
}
