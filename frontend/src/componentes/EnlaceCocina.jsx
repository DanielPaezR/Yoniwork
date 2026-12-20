// Enlace de la pantalla de cocina: se abre en cualquier celular, tableta o
// televisor con navegador, sin usuario ni clave.
import { useEffect, useState } from 'react'
import { Copy, ExternalLink, RefreshCw, Share2 } from 'lucide-react'
import { Hoja } from './InventarioHojas'
import { pedir } from '../servicios/api'

export default function EnlaceCocina({ negocio, alCerrar }) {
  const [token, setToken] = useState(null)
  const [codigo, setCodigo] = useState(null)
  const [error, setError] = useState('')
  const [copiado, setCopiado] = useState(false)
  const pedirToken = nuevo => pedir('POST', '/cocina/enlace', { negocio_id: negocio.id, nuevo })
    .then(r => { setToken(r.token); setCodigo(r.codigo) }).catch(e => setError(e.message === 'Sin conexión' ? 'Necesitas señal para sacar el enlace.' : e.message))
  useEffect(() => { pedirToken(false) }, [negocio.id])
  // Código corto: fácil de escribir a mano en el control del televisor.
  const enlace = codigo ? `${location.origin}/c/${codigo}` : token ? `${location.origin}/k/${token}` : ''
  const corto = enlace.replace(/^https?:\/\//, '')

  async function compartir() {
    const texto = `Pantalla de cocina de ${negocio.nombre}: ${enlace}`
    if (navigator.share) { try { await navigator.share({ title: 'Cocina', text: texto }); return } catch {} }
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank')
  }

  return (
    <Hoja titulo={`👩‍🍳 Cocina · ${negocio.nombre}`} alCerrar={alCerrar}>
      <p>Ábrelo en el aparato que quede en la cocina (una tableta, un celular viejo o un televisor con navegador). Ahí salen los pedidos: a la izquierda los 2 más viejos con todo el detalle y a la derecha la cola, que pasa sola. Es solo para mirar: el mesero marca <b>Listo</b> desde su celular.</p>
      {error && <p className="error">{error}</p>}
      {token && (
        <>
          <div className="enlace-caja enlace-corto">{corto}</div>
          {codigo && <small className="tenue">En el televisor escribe exactamente eso en la barra de direcciones (sin www). El código es <b className="codigo-cocina">{codigo}</b>.</small>}
          <button className="boton primario grande" onClick={compartir}><Share2 size={18} /> Enviar el enlace</button>
          <div className="fila">
            <button className="boton crece" onClick={() => { navigator.clipboard?.writeText(enlace); setCopiado(true) }}><Copy size={16} /> {copiado ? 'Copiado' : 'Copiar'}</button>
            <a className="boton crece" href={enlace} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Abrir aquí</a>
          </div>
          <small className="tenue">Mientras no haya pantalla, sirve el celular de alguien de la cocina o de la caja. El aparato no necesita la app instalada.</small>
          <button className="boton chico" onClick={() => confirm('El enlace de ahora deja de servir. ¿Hago uno nuevo?') && pedirToken(true)}>
            <RefreshCw size={14} /> Cambiar enlace
          </button>
        </>
      )}
    </Hoja>
  )
}
