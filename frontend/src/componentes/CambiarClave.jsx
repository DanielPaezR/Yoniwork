// Cambiar la propia contraseña, y el aviso para quien sigue con la que le dieron.
import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { Hoja } from './InventarioHojas'
import { pedir, sesion } from '../servicios/api'

export default function CambiarClave({ alCerrar }) {
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [otra, setOtra] = useState('')
  const [error, setError] = useState('')
  const [listo, setListo] = useState(false)
  async function guardar(e) {
    e.preventDefault()
    setError('')
    if (nueva.length < 6) return setError('La nueva debe tener al menos 6 caracteres')
    if (nueva !== otra) return setError('Las dos nuevas no son iguales')
    try {
      await pedir('POST', '/auth/clave', { actual, nueva })
      const u = sesion.usuario()
      if (u) sesion.guardar(sesion.token(), { ...u, clave_temporal: false })
      window.dispatchEvent(new Event('clave-cambiada'))
      setListo(true)
    } catch (err) { setError(err.message === 'Sin conexión' ? 'Necesitas señal para cambiarla.' : err.message) }
  }
  return (
    <Hoja titulo="Cambiar mi contraseña" alCerrar={alCerrar}>
      {listo ? (
        <>
          <p className="positivo">Listo. La próxima vez entra con la nueva.</p>
          <button className="boton primario grande" onClick={alCerrar}>Cerrar</button>
        </>
      ) : (
        <form onSubmit={guardar}>
          <input className="campo" type="password" autoComplete="current-password" placeholder="La que tienes ahora" value={actual} onChange={e => setActual(e.target.value)} required />
          <input className="campo" type="password" autoComplete="new-password" placeholder="La nueva (mínimo 6)" value={nueva} onChange={e => setNueva(e.target.value)} required />
          <input className="campo" type="password" autoComplete="new-password" placeholder="Repite la nueva" value={otra} onChange={e => setOtra(e.target.value)} required />
          {error && <p className="error">{error}</p>}
          <button className="boton primario grande"><KeyRound size={16} /> Cambiar</button>
        </form>
      )}
    </Hoja>
  )
}

// Aviso para quien entró con la contraseña que le dieron.
export function AvisoClave() {
  const [abierta, setAbierta] = useState(false)
  const [, refrescar] = useState(0)
  if (!sesion.usuario()?.clave_temporal) return null
  return (
    <>
      <button className="aviso-clave" onClick={() => setAbierta(true)}>
        <KeyRound size={18} />
        <span className="crece">Estás con la contraseña que te dieron. <b>Ponle una tuya</b></span>
      </button>
      {abierta && <CambiarClave alCerrar={() => { setAbierta(false); refrescar(x => x + 1) }} />}
    </>
  )
}
