// "Cómo se usa": el tutorial con capturas, dentro de la app. Con ?ver=pantalla
// abre directo el paso de esa pantalla (botones "?").
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { X } from 'lucide-react'
import { cargarTutorial, rolTutorial } from '../servicios/ayuda'

export default function Ayuda() {
  const navegar = useNavigate()
  const [params] = useSearchParams()
  const esAdmin = rolTutorial() === 'yoni'
  const [rol, setRol] = useState(esAdmin && ['enc', 'mesero'].includes(params.get('rol')) ? params.get('rol') : rolTutorial())
  const [url, setUrl] = useState(null)
  const [error, setError] = useState('')
  const ver = params.get('ver')

  useEffect(() => {
    let blob = null, vivo = true
    setUrl(null); setError('')
    cargarTutorial(rol).then(html => {
      if (!vivo) return
      // Se abre como página aparte (blob) para que el tutorial maneje sus propias vistas.
      blob = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
      setUrl(`${blob}#${rol}${ver ? '/ver-' + ver : ''}`)
    }).catch(e => vivo && setError(e.message))
    return () => { vivo = false; if (blob) URL.revokeObjectURL(blob) }
  }, [rol, ver])

  const cerrar = () => (window.history.length > 1 ? navegar(-1) : navegar('/'))

  return (
    <div className="ayuda">
      <header className="ayuda-cabeza">
        <h1 className="crece">Cómo se usa</h1>
        {esAdmin && (
          <div className="segmentos ayuda-roles">
            <button className={`segmento ${rol === 'yoni' ? 'activo' : ''}`} onClick={() => setRol('yoni')}>El mío</button>
            <button className={`segmento ${rol === 'enc' ? 'activo' : ''}`} onClick={() => setRol('enc')}>Encargados</button>
            <button className={`segmento ${rol === 'mesero' ? 'activo' : ''}`} onClick={() => setRol('mesero')}>Meseros</button>
          </div>
        )}
        <button className="icono" onClick={cerrar} aria-label="Cerrar"><X size={22} /></button>
      </header>
      {error && <p className="error ayuda-mensaje">{error}</p>}
      {!url && !error && <p className="tenue ayuda-mensaje">Abriendo el tutorial…</p>}
      {url && <iframe key={url} src={url} title="Tutorial de YoniWork" />}
    </div>
  )
}
