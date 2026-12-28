// El negocio que se está mirando: uno solo para toda la app. Al cambiarlo en
// una pantalla, las demás abren con ese mismo. El encargado y el mesero solo
// tienen el suyo, así que no ven el selector.
import { useState } from 'react'
import { useDatos, sesion } from '../servicios/api'
import { negocioCaja } from '../servicios/caja'

const leer = k => { try { return localStorage.getItem(k) } catch { return null } }
const poner = (k, v) => { try { localStorage.setItem(k, v) } catch {} }

// conTodos: la pantalla puede sumar todos los negocios (id = null).
// solo: qué negocios aplican (el menú del día no es de la discoteca).
export function useNegocio({ conTodos = false, solo } = {}) {
  const { datos, recargar } = useDatos('/negocios')
  const suyo = Number(sesion.usuario()?.negocio_id) || null
  const [elegido, setElegido] = useState(() => (conTodos && leer('negocio_todos') !== '0' ? null : negocioCaja()))
  const negocios = datos && (solo ? datos.filter(solo) : datos)
  const vale = negocios ? negocios.some(n => n.id === elegido) : !solo
  const id = suyo || (elegido && vale ? elegido : conTodos ? null : negocios?.[0]?.id || null)
  function elegir(nid) {
    if (nid) poner('negocio_caja', nid)
    if (conTodos) poner('negocio_todos', nid ? '0' : '1')
    setElegido(nid || null)
  }
  return { id, negocio: datos?.find(n => n.id === id) || null, negocios: negocios || [], elegir, conTodos, recargar }
}

// extra: otra opción al final, { nombre, activo, alTocar }.
// antes: por si hay algo que guardar primero (devuelve false para no cambiar).
export default function SelectorNegocio({ de, antes, extra }) {
  const { id, negocios, elegir, conTodos } = de
  if (sesion.usuario()?.negocio_id || negocios.length < 2) return null
  const tocar = nid => { if ((nid !== id || extra?.activo) && antes?.() !== false) elegir(nid) }
  return (
    <div className="chips desplazable selector-negocio" role="group" aria-label="Negocio">
      {conTodos && <button className={`chip ${!id && !extra?.activo ? 'activo' : ''}`} onClick={() => tocar(null)}>Todos</button>}
      {negocios.map(n => (
        <button key={n.id} className={`chip cuenta ${id === n.id && !extra?.activo ? 'activo' : ''}`} style={{ '--color': n.color }} onClick={() => tocar(n.id)}>{n.nombre}</button>
      ))}
      {extra && <button className={`chip ${extra.activo ? 'activo' : ''}`} onClick={extra.alTocar}>{extra.nombre}</button>}
    </div>
  )
}
