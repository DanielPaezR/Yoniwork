import { useState } from 'react'
import { User, Lock, Eye, EyeOff, UtensilsCrossed, Music2, Pizza, ArrowRight } from 'lucide-react'
import { pedir, sesion } from '../servicios/api'
import SugerenciaInstalar from '../componentes/SugerenciaInstalar'

const NEGOCIOS = [
  { icono: UtensilsCrossed, nombre: 'El Mirador', tipo: 'Restaurante' },
  { icono: Music2, nombre: 'La Estación', tipo: 'Discoteca' },
  { icono: Pizza, nombre: 'Pizzería', tipo: 'Muy pronto', pronto: true },
]


export default function Login({ alEntrar }) {
  const [usuario, setUsuario] = useState('')
  const [password, setPassword] = useState('')
  const [verClave, setVerClave] = useState(false)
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
      <div className="login-cielo" aria-hidden="true">
        <span className="burbuja b1" />
        <span className="burbuja b2" />
        <span className="burbuja b3" />
      </div>

      <SugerenciaInstalar enLogin />

      <div className="login-marca">
        <img src="/logo.svg" alt="" width="88" height="88" />
        <h1>YoniWork</h1>
        <p>Tus negocios, en orden y en el bolsillo</p>
      </div>

      <div className="login-negocios">
        {NEGOCIOS.map(n => (
          <div key={n.nombre} className={`login-negocio ${n.pronto ? 'pronto' : ''}`}>
            <n.icono size={18} />
            <div><strong>{n.nombre}</strong><small>{n.tipo}</small></div>
          </div>
        ))}
      </div>

      <form onSubmit={entrar} className="login-caja">
        <h2>Entrar</h2>
        <label className="login-campo">
          <User size={18} />
          <input value={usuario} onChange={e => setUsuario(e.target.value)} placeholder="Usuario"
            autoCapitalize="none" autoComplete="username" required />
        </label>
        <label className="login-campo">
          <Lock size={18} />
          <input type={verClave ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)}
            placeholder="Contraseña" autoComplete="current-password" required />
          <button type="button" className="icono" onClick={() => setVerClave(v => !v)} aria-label={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
            {verClave ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </label>
        {error && <p className="error">{error}</p>}
        <button className="boton primario grande" disabled={enviando}>
          {enviando ? 'Entrando…' : <>Entrar <ArrowRight size={18} /></>}
        </button>
      </form>
    </div>
  )
}
