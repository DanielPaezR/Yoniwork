// La lista guardada de platos del menú del día: un toque marca (o quita) lo
// que hay hoy. Cada plato guarda qué incluye y con qué secos se puede pedir.
import { useState } from 'react'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useDatos, pedir } from '../servicios/api'
import { porTipoDia } from '../servicios/platos'

export default function PlatosDeHoy({ negocioId, alCambiar, soloLista }) {
  const { datos: bajados } = useDatos(`/menu-platos?negocio_id=${negocioId}`)
  const [nuevos, setNuevos] = useState(null) // lo último que respondió el servidor
  const [form, setForm] = useState(null) // { id?, nombre, incluye, secos }
  const [seco, setSeco] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const datos = nuevos || bajados
  if (!datos) return <p className="tenue">Cargando…</p>
  const esHoy = p => datos.hoy.some(h => (h.id ? h.id === p.id : h.nombre.toLowerCase() === p.nombre.toLowerCase()))

  async function mandar(metodo, ruta, cuerpo = {}) {
    if (ocupado) return false
    setOcupado(true)
    try {
      setNuevos(await pedir(metodo, ruta, { negocio_id: negocioId, ...cuerpo }))
      alCambiar?.()
      return true
    } catch (e) {
      alert(e.message === 'Sin conexión' ? 'Necesitas señal para cambiar los platos de hoy.' : e.message)
      return false
    } finally { setOcupado(false) }
  }
  const abrir = p => { setSeco(''); setForm(p ? { ...p, sopa: p.sopa || '', ...(p.tipo === 'menu' ? { seco: p.secos[0] || '' } : {}) } : { nombre: '', incluye: '', secos: [], tipo: null, fijo: false }) }
  // Lo que quedó escrito sin tocar "Agregar" también cuenta.
  const secosDe = () => {
    const t = seco.trim()
    return t && !form.secos.some(s => s.toLowerCase() === t.toLowerCase()) ? [...form.secos, t] : form.secos
  }
  async function guardar(hoy) {
    if (!form.tipo) return alert('Elige si es menú completo, sopa o seco')
    if (esMenu && !(form.sopa?.trim() && form.seco?.trim())) return alert('Escribe la sopa y el seco')
    const cuerpo = esMenu ? { tipo: 'menu', sopa: form.sopa, seco: form.seco, incluye: form.incluye, fijo: !!form.fijo, hoy } : { tipo: form.tipo, nombre: form.nombre, incluye: form.incluye, secos: secosDe(), fijo: !!form.fijo, hoy }
    if (await mandar(form.id ? 'PUT' : 'POST', form.id ? `/menu-platos/${form.id}` : '/menu-platos', cuerpo)) setForm(null)
  }

  const esMenu = form?.tipo === 'menu'
  const falta = form && (esMenu ? !(form.sopa?.trim() && form.seco?.trim()) : !form.nombre.trim())

  // Solo la lista guardada, sin marcar los de hoy (pantalla Menú del día).
  if (soloLista && !form) {
    return porTipoDia(datos.platos).map(g => (
      <div key={g.k}>
        <small className="hoy-tipo">{g.titulo}</small>
        <div className="platos-hoy-lista">
          {g.lista.map(p => (
            <button key={p.id} className="plato-hoy plato-guardado" onClick={() => abrir(p)}>
              <span className="crece"><strong>{p.fijo && '📌 '}{p.nombre}</strong>{p.tipo !== 'menu' && p.secos.length > 0 && <small>Seco: {p.secos.join(' o ').toLowerCase()}</small>}</span>
              <Pencil size={16} />
            </button>
          ))}
        </div>
      </div>
    ))
  }

  if (form) {
    return (
      <div className="plato-dia-form">
        <h3>{form.id ? 'Cambiar plato' : 'Plato nuevo'}</h3>
        {!(form.id && form.tipo === 'menu') && <div className="campo-etiquetado"><span>¿Qué es?</span>
          <div className="chips">
            {[...(form.id ? [] : [['menu', '🍱 Menú completo']]), ['sopa', '🍲 Sopa'], ['seco', '🍽️ Seco']].map(([k, t]) => (
              <button key={k} type="button" className={`chip ${form.tipo === k ? 'activo' : ''}`} aria-pressed={form.tipo === k} onClick={() => setForm({ ...form, tipo: k })}>{t}</button>
            ))}
          </div></div>}
        {esMenu ? <>
          <label className="campo-etiquetado"><span>Sopa</span>
            <input className="campo" placeholder="Ej. Sopa de guineo" value={form.sopa || ''} maxLength={80} onChange={e => setForm({ ...form, sopa: e.target.value })} /></label>
          <label className="campo-etiquetado"><span>Seco</span>
            <input className="campo" placeholder="Ej. Carne molida" value={form.seco || ''} maxLength={50} onChange={e => setForm({ ...form, seco: e.target.value })} /></label>
        </> : (
          <label className="campo-etiquetado"><span>Nombre</span>
            <input className="campo" placeholder="Ej. Sopa de guineo" value={form.nombre} maxLength={80} onChange={e => setForm({ ...form, nombre: e.target.value })} /></label>
        )}
        <label className="campo-etiquetado"><span>Qué incluye</span>
          <input className="campo" placeholder="Ej. arroz, ensalada y tajada" value={form.incluye} maxLength={200} onChange={e => setForm({ ...form, incluye: e.target.value })} /></label>
        {!esMenu && (form.tipo === 'sopa' || form.secos.length > 0) && (
        <div className="campo-etiquetado"><span>Secos para escoger</span>
          <small className="tenue">Los que van con esta sopa. Salen en los botones de Secos y también se pueden pedir solos o con otra sopa.</small>
          {form.secos.length > 0 && (
            <div className="chips">
              {form.secos.map(s => <button key={s} type="button" className="chip activo" aria-label={`Quitar ${s}`} onClick={() => setForm({ ...form, secos: form.secos.filter(x => x !== s) })}>{s} <X size={13} /></button>)}
            </div>
          )}
          <form className="fila" onSubmit={e => { e.preventDefault(); setForm({ ...form, secos: secosDe() }); setSeco('') }}>
            <input className="campo crece" aria-label="Seco" placeholder="Ej. Carne molida" value={seco} maxLength={50} onChange={e => setSeco(e.target.value)} />
            <button className="boton" disabled={!seco.trim()}>Agregar</button>
          </form>
        </div>
        )}
        <label className="interruptor-fila">
          <input type="checkbox" checked={!!form.fijo} onChange={e => setForm({ ...form, fijo: e.target.checked })} />
          <span>📌 Va fijo todos los días</span>
        </label>
        {form.id
          ? <button className="boton primario grande" disabled={ocupado || falta} onClick={() => guardar()}>Guardar</button>
          : <>
              <button className="boton primario grande" disabled={ocupado || falta} onClick={() => guardar(true)}>Guardar y ponerlo hoy</button>
              <button className="boton grande" disabled={ocupado || falta} onClick={() => guardar(false)}>Solo guardar en la lista</button>
            </>}
        <div className="fila">
          <button className="boton crece" onClick={() => setForm(null)}>Cancelar</button>
          {form.id && <button className="boton peligro" disabled={ocupado} onClick={async () => {
            if (confirm(`¿Quitar ${form.nombre} de la lista?`) && await mandar('POST', `/menu-platos/${form.id}/quitar`)) setForm(null)
          }}><Trash2 size={15} /> Quitar</button>}
        </div>
      </div>
    )
  }

  return (
    <div className="platos-hoy">
      <p className={datos.hoy.length ? 'pequeño' : 'aviso pequeño'}>
        {datos.hoy.length
          ? <><b>Hoy hay:</b> {datos.hoy.map(p => p.nombre).join(' · ')}{datos.de === 'ciclo' && <span className="tenue"> (del ciclo)</span>}</>
          : datos.platos.length ? 'Hoy no hay platos marcados. Toca los que hay hoy.' : 'La lista está vacía. Agrega el primer plato.'}
      </p>
      {datos.fijos?.length > 0 && <p className="tenue pequeño">📌 Todos los días va también: {datos.fijos.map(f => f.nombre).join(' · ')}</p>}
      {porTipoDia(datos.platos).map(g => (<div key={g.k}>
      <small className="hoy-tipo">{g.titulo}</small>
      <div className="platos-hoy-lista">
        {g.lista.map(p => (
          <div key={p.id} className={`plato-hoy ${esHoy(p) || p.fijo ? 'activo' : ''}`}>
            <button className="plato-hoy-marcar" aria-pressed={esHoy(p) || p.fijo} disabled={ocupado || p.fijo} onClick={() => mandar('PUT', '/menu-platos/hoy', { id: p.id, hoy: !esHoy(p) })}>
              <span className="plato-hoy-check">{(esHoy(p) || p.fijo) && <Check size={16} />}</span>
              <span className="crece">
                <strong>{p.nombre}</strong>
                {p.fijo && <small>📌 Todos los días</small>}
                {p.incluye && <small>{p.incluye}</small>}
                {p.tipo !== 'menu' && p.secos.length > 0 && <small>Seco: {p.secos.join(' o ').toLowerCase()}</small>}
              </span>
            </button>
            <button className="icono" onClick={() => abrir(p)} aria-label={`Cambiar ${p.nombre}`}><Pencil size={16} /></button>
          </div>
        ))}
      </div></div>))}
      <div className="fila envolver">
        <button className="boton chico" onClick={() => abrir(null)}><Plus size={14} /> Plato nuevo</button>
        {datos.de === 'lista' && datos.ciclo_hoy && <button className="boton chico" disabled={ocupado} onClick={() => mandar('PUT', '/menu-platos/hoy', { ciclo: true })}>Usar los del ciclo</button>}
      </div>
    </div>
  )
}
