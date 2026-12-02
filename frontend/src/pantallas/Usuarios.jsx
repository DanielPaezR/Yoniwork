import { useState } from 'react'
import Cabecera from '../componentes/Cabecera'
import { useNavigate } from 'react-router-dom'
import { UserPlus } from 'lucide-react'
import { useDatos, pedir } from '../servicios/api'

// Yoni crea los accesos de los encargados (Sebastián y Laura).
export default function Usuarios() {
  const navegar = useNavigate()
  const { datos: usuarios, recargar } = useDatos('/auth/usuarios')
  const { datos: negocios } = useDatos('/negocios')
  const [form, setForm] = useState({ nombre: '', usuario: '', password: '', rol: 'encargado', negocio_id: null })
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const campo = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  async function crear(e) {
    e.preventDefault()
    setError(''); setOk('')
    if (form.rol === 'encargado' && !form.negocio_id) return setError('Elige el negocio del encargado')
    try {
      await pedir('POST', '/auth/usuarios', form)
      setOk(`Listo: ${form.nombre} entra con el usuario "${form.usuario.trim().toLowerCase()}"`)
      setForm({ nombre: '', usuario: '', password: '', rol: 'encargado', negocio_id: null })
      recargar()
    } catch (err) {
      setError(err.message)
    }
  }

  const negocio = id => negocios?.find(n => n.id === id)?.nombre || 'Todos'
  return (
    <>
      <Cabecera titulo="Usuarios" ayuda="usuarios" alVolver={() => navegar('/mas')} />
      <section className="tarjeta">
        {(usuarios || []).map(u => (
          <div key={u.id} className="fila-negocio">
            <div className="crece"><strong>{u.nombre}</strong> <small className="tenue">@{u.usuario}</small></div>
            <span className="chip">{u.rol === 'admin' ? 'Admin' : `Encargado · ${negocio(u.negocio_id)}`}</span>
          </div>
        ))}
      </section>
      <form className="tarjeta" onSubmit={crear}>
        <h3>Nuevo acceso</h3>
        <input className="campo" placeholder="Nombre (ej. Sebastián)" value={form.nombre} onChange={campo('nombre')} required />
        <input className="campo" placeholder="Usuario para entrar (ej. sebastian)" value={form.usuario} onChange={campo('usuario')} autoCapitalize="none" required />
        <input className="campo" placeholder="Contraseña (mínimo 6)" value={form.password} onChange={campo('password')} minLength={6} required />
        <div className="chips">
          <button type="button" className={`chip ${form.rol === 'encargado' ? 'activo' : ''}`} onClick={() => setForm(f => ({ ...f, rol: 'encargado' }))}>Encargado</button>
          <button type="button" className={`chip ${form.rol === 'admin' ? 'activo' : ''}`} onClick={() => setForm(f => ({ ...f, rol: 'admin', negocio_id: null }))}>Admin</button>
        </div>
        {form.rol === 'encargado' && (
          <div className="chips">
            {(negocios || []).map(n => (
              <button type="button" key={n.id} className={`chip cuenta ${form.negocio_id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
                onClick={() => setForm(f => ({ ...f, negocio_id: n.id }))}>{n.nombre}</button>
            ))}
          </div>
        )}
        {error && <p className="error">{error}</p>}
        {ok && <p className="positivo">{ok}</p>}
        <button className="boton primario grande"><UserPlus size={16} /> Crear acceso</button>
      </form>
    </>
  )
}
