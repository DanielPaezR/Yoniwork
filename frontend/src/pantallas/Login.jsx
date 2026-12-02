import { useState } from 'react'
import { pedir, sesion } from '../servicios/api'

export default function Login({ alEntrar }) {
  const [usuario, setUsuario] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e) {
    e.preventDefault()
    setEnviando(true)
    setError('')
    try {
      const r = await pedir('POST', '/auth/login', { usuario, password })
      sesion.guardar(r.token, r.usuario)
      alEntrar(r.usuario)
    } catch (err) {
      setError(err.message === 'Sin conexión' ? 'Necesitas conexión para entrar la primera vez' : err.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="login">
      <form onSubmit={entrar} className="login-caja">
        <img src="/icon-192.png" alt="" width="64" height="64" />
        <h1>YoniWork</h1>
        <p className="tenue">Restaurante · Discoteca · Pizzería</p>
        <label>Usuario
          <input value={usuario} onChange={e => setUsuario(e.target.value)} autoCapitalize="none" autoComplete="username" required />
        </label>
        <label>Contraseña
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="boton primario grande" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  )
}
