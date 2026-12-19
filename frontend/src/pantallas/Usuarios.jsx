import { useState } from 'react'
import Cabecera from '../componentes/Cabecera'
import { useNavigate } from 'react-router-dom'
import { UserPlus, KeyRound, Trash2 } from 'lucide-react'
import { Hoja } from '../componentes/InventarioHojas'
import { useDatos, pedir, sesion } from '../servicios/api'

// Yoni crea los accesos de los encargados (Sebastián y Laura).
export default function Usuarios() {
  const navegar = useNavigate()
  const { datos: usuarios, recargar } = useDatos('/auth/usuarios')
  const { datos: negocios } = useDatos('/negocios')
  const [form, setForm] = useState({ nombre: '', usuario: '', password: '', rol: 'encargado', negocio_id: null })
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [elegido, setElegido] = useState(null)
  const campo = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  async function crear(e) {
    e.preventDefault()
    setError(''); setOk('')
    if (form.rol !== 'admin' && !form.negocio_id) return setError(`Elige el negocio del ${form.rol}`)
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
          <button key={u.id} className={`fila-negocio fila-boton ${u.activo ? '' : 'inactivo'}`} onClick={() => setElegido(u)}>
            <div className="crece"><strong>{u.nombre}</strong> <small className="tenue">{u.usuario}</small></div>
            <span className="chip">{!u.activo ? 'Sin acceso' : u.rol === 'admin' ? 'Admin' : `${u.rol === 'mesero' ? 'Mesero' : 'Encargado'} · ${negocio(u.negocio_id)}`}</span>
          </button>
        ))}
      </section>
      <form className="tarjeta" onSubmit={crear}>
        <h3>Nuevo acceso</h3>
        <input className="campo" placeholder="Nombre (ej. Sebastián)" value={form.nombre} onChange={campo('nombre')} required />
        <input className="campo" placeholder="Usuario para entrar (ej. david@elmirador.com)" value={form.usuario} onChange={campo('usuario')} autoCapitalize="none" required />
        <input className="campo" placeholder="Contraseña (mínimo 6)" value={form.password} onChange={campo('password')} minLength={6} required />
        <div className="chips">
          <button type="button" className={`chip ${form.rol === 'encargado' ? 'activo' : ''}`} onClick={() => setForm(f => ({ ...f, rol: 'encargado' }))}>Encargado</button>
          <button type="button" className={`chip ${form.rol === 'mesero' ? 'activo' : ''}`} onClick={() => setForm(f => ({ ...f, rol: 'mesero' }))}>Mesero</button>
          <button type="button" className={`chip ${form.rol === 'admin' ? 'activo' : ''}`} onClick={() => setForm(f => ({ ...f, rol: 'admin', negocio_id: null }))}>Admin</button>
        </div>
        {form.rol === 'mesero' && <p className="tenue pequeño">El mesero entra a la caja y a Pedidos: abre mesas, toma y cambia pedidos, marca listo y entregado cada plato, confirma pedidos y marca mesas limpias. No cobra, no abre ni cierra la caja y no ve plata.</p>}
        {form.rol !== 'admin' && (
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
      {elegido && <EditarAcceso u={elegido} negocios={negocios || []} alCerrar={() => setElegido(null)} alGuardar={() => { setElegido(null); recargar() }} />}
    </>
  )
}

// Ponerle contraseña nueva a quien la olvidó, o quitarle / devolverle el acceso.
const ROLES = [
  ['encargado', 'Encargado', 'Maneja la caja de su negocio: cobra, abre y cierra, gastos, mesas, menú del día e inventario.'],
  ['mesero', 'Mesero', 'Caja y Pedidos: abre mesas, toma y cambia pedidos, marca listo y entregado, confirma pedidos, marca mesas limpias y anula cuentas (con motivo). No cobra ni ve plata.'],
  ['admin', 'Admin', 'Ve y maneja todo, en todos los negocios, igual que Yoni.'],
]
const nombreRol = r => ROLES.find(x => x[0] === r)?.[1] || r

function EditarAcceso({ u, negocios, alCerrar, alGuardar }) {
  const [clave, setClave] = useState('')
  const [aviso, setAviso] = useState('')
  const [rol, setRol] = useState(u.rol)
  const [negocioId, setNegocioId] = useState(u.negocio_id)
  const [errorRol, setErrorRol] = useState('')
  const soyYo = sesion.usuario()?.id === u.id
  const cambio = rol !== u.rol || (rol !== 'admin' && negocioId !== u.negocio_id)
  async function guardarRol() {
    setErrorRol('')
    if (rol !== 'admin' && !negocioId) return setErrorRol('Elige el negocio')
    const neg = negocios.find(n => n.id === negocioId)?.nombre
    if (!confirm(`¿Cambiar a ${u.nombre} a ${nombreRol(rol)}${rol !== 'admin' ? ` de ${neg}` : ''}? Le cambia en su celular en menos de un minuto.`)) return
    try { await pedir('PATCH', `/auth/usuarios/${u.id}`, { rol, negocio_id: rol === 'admin' ? null : negocioId }); alGuardar() }
    catch (err) { setErrorRol(err.message) }
  }
  async function ponerClave(e) {
    e.preventDefault()
    try { await pedir('POST', `/auth/usuarios/${u.id}/clave`, { nueva: clave }); setAviso(`Listo: ${u.nombre} entra con "${clave}" y la app le pedirá cambiarla.`); setClave('') }
    catch (err) { setAviso(err.message) }
  }
  async function borrar() {
    if (!confirm(`¿Borrar a ${u.nombre}? No podrá entrar más y sale de la lista. Lo que ya registró (cuentas, caja, gastos) se queda con su nombre.`)) return
    try { await pedir('DELETE', `/auth/usuarios/${u.id}`); alGuardar() } catch (err) { alert(err.message) }
  }
  async function acceso() {
    if (u.activo && !confirm(`${u.nombre} ya no podrá entrar. ¿Seguro?`)) return
    try { await pedir('PATCH', `/auth/usuarios/${u.id}`, { activo: !u.activo }); alGuardar() } catch (err) { alert(err.message) }
  }
  return (
    <Hoja titulo={u.nombre} alCerrar={alCerrar}>
      <p className="tenue">Entra con <b>{u.usuario}</b></p>
      {!soyYo && (
        <div className="editar-rol">
          <h4>Rol</h4>
          <div className="chips">
            {ROLES.map(([k, t]) => (
              <button type="button" key={k} className={`chip ${rol === k ? 'activo' : ''}`} onClick={() => setRol(k)}>{t}</button>
            ))}
          </div>
          <p className="tenue pequeño">{ROLES.find(x => x[0] === rol)?.[2]}</p>
          {rol !== 'admin' && (
            <div className="chips">
              {negocios.map(n => (
                <button type="button" key={n.id} className={`chip cuenta ${negocioId === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
                  onClick={() => setNegocioId(n.id)}>{n.nombre}</button>
              ))}
            </div>
          )}
          {errorRol && <p className="error">{errorRol}</p>}
          {cambio && <button className="boton primario grande" onClick={guardarRol}>Guardar el cambio de rol</button>}
        </div>
      )}
      <h4>Contraseña</h4>
      <form onSubmit={ponerClave}>
        <input className="campo" placeholder="Contraseña nueva (mínimo 6)" value={clave} minLength={6} onChange={e => setClave(e.target.value)} required />
        <button className="boton primario grande"><KeyRound size={16} /> Ponerle esta contraseña</button>
      </form>
      {aviso && <p className="positivo">{aviso}</p>}
      {u.rol !== 'admin' && (
        <button className={`boton grande ${u.activo ? 'peligro' : ''}`} onClick={acceso}>{u.activo ? 'Quitarle el acceso' : 'Devolverle el acceso'}</button>
      )}
      {!soyYo && (
        <button className="boton grande peligro" onClick={borrar}><Trash2 size={16} /> Borrar usuario</button>
      )}
    </Hoja>
  )
}
