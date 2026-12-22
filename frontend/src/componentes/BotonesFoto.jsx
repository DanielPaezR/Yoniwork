import { useState } from 'react'
import { Camera, Image } from 'lucide-react'
import { achicarFoto } from '../servicios/fotos'

// Tomar una foto (abre la cámara de una) o escogerla de la galería (el
// pantallazo que mandan por WhatsApp). La entrega ya achicada.
export default function BotonesFoto({ alTener, otra = false }) {
  const [leyendo, setLeyendo] = useState(false)
  async function elegir(e) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    setLeyendo(true)
    try { await alTener(await achicarFoto(archivo, 1200, 0.72)) } catch (err) { alert(err.message) } finally { setLeyendo(false) }
  }
  return (
    <div className="botones-foto">
      <label className={`boton primario ${leyendo ? 'ocupado' : ''}`}><Camera size={16} /> {leyendo ? 'Un momento…' : otra ? 'Otra foto' : 'Tomar foto'}
        <input type="file" accept="image/*" capture="environment" hidden disabled={leyendo} onChange={elegir} /></label>
      <label className="boton"><Image size={16} /> Galería
        <input type="file" accept="image/*" hidden disabled={leyendo} onChange={elegir} /></label>
    </div>
  )
}
