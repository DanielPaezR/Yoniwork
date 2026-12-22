import { useState } from 'react'
import { Search, UserPlus, X } from 'lucide-react'
import { useDatos, uuid } from '../servicios/api'
import { pesos } from '../utils/formato'

const plano = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
// Busca por nombre o teléfono, sin importar tildes ni espacios.
export const buscarClientes = (lista, texto) => {
  const q = plano(texto), num = q.replace(/\D/g, '')
  return !q ? lista : lista.filter(c => plano(c.nombre).includes(q) || (num.length >= 3 && (c.telefono || '').replace(/\D/g, '').includes(num)))
}

// A quién se le fía: uno de la lista o uno nuevo, sin salir del cobro.
// Entrega { id, nombre, saldo } o, si es nuevo, { client_uuid, nombre, telefono }.
export default function ElegirCliente({ negocioId, cliente, alElegir, sugerido = {} }) {
  const { datos, error } = useDatos(`/clientes?negocio_id=${negocioId}`)
  const [buscar, setBuscar] = useState('')
  const [nuevo, setNuevo] = useState(null)
  const lista = datos || []

  if (cliente) return (
    <div className="cliente-elegido">
      <div className="crece"><small className="tenue">Se le fía a</small><strong>{cliente.nombre}</strong>
        <small className="tenue">{cliente.id ? (cliente.saldo > 0 ? `Ya debe ${pesos(cliente.saldo)}` : 'No debe nada') : 'Cliente nuevo'}</small></div>
      <button className="boton chico" onClick={() => alElegir(null)}>Cambiar</button>
    </div>
  )

  if (nuevo) {
    const nombre = nuevo.nombre.trim()
    const repetido = lista.find(c => plano(c.nombre) === plano(nombre))
    return (
      <div className="cliente-elegir">
        <div className="fila-titulo"><strong>Cliente nuevo</strong><button className="icono" onClick={() => setNuevo(null)} aria-label="Volver a la lista"><X size={18} /></button></div>
        <input className="campo" autoFocus placeholder="Nombre y apellido" maxLength={80} value={nuevo.nombre} onChange={e => setNuevo(n => ({ ...n, nombre: e.target.value }))} />
        <input className="campo" inputMode="tel" placeholder="Teléfono (opcional)" maxLength={30} value={nuevo.telefono} onChange={e => setNuevo(n => ({ ...n, telefono: e.target.value }))} />
        {repetido && <p className="aviso">Ya hay un cliente «{repetido.nombre}». Si es otra persona, ponle el apellido o un apodo.</p>}
        <button className="boton primario grande" disabled={!nombre || !!repetido} onClick={() => alElegir({ client_uuid: uuid(), nombre, telefono: nuevo.telefono.trim() })}>Fiarle a {nombre || '…'}</button>
      </div>
    )
  }

  const visibles = buscarClientes(lista, buscar).slice(0, 30)
  const esTelefono = /^[\d\s+]{5,}$/.test(buscar)
  return (
    <div className="cliente-elegir">
      <strong>¿A quién se le fía?</strong>
      <div className="buscador"><Search size={16} /><input placeholder="Buscar nombre o teléfono" value={buscar} onChange={e => setBuscar(e.target.value)} /></div>
      <div className="cliente-lista">
        {visibles.map(c => (
          <button key={c.id} className="movimiento" onClick={() => alElegir({ id: c.id, nombre: c.nombre, saldo: c.saldo })}>
            <div className="crece"><strong>{c.nombre}</strong>{c.telefono && <small>{c.telefono}</small>}</div>
            <span className={c.saldo > 0 ? 'negativo' : 'tenue'}>{c.saldo > 0 ? `debe ${pesos(c.saldo)}` : 'al día'}</span>
          </button>
        ))}
        {!datos && <p className="tenue">{error || 'Cargando…'}</p>}
        {datos && !visibles.length && <p className="tenue pequeño">{lista.length ? 'Nadie con ese nombre.' : 'Todavía no hay clientes.'}</p>}
      </div>
      <button className="boton" onClick={() => setNuevo({ nombre: (esTelefono ? '' : buscar.trim()) || sugerido.nombre || '', telefono: (esTelefono ? buscar.trim() : '') || sugerido.telefono || '' })}>
        <UserPlus size={16} /> {buscar.trim() && !esTelefono && !visibles.length ? `Crear «${buscar.trim()}»` : 'Cliente nuevo'}</button>
    </div>
  )
}
