// La lista guardada de platos del menú del día: un toque marca (o quita) lo
// que hay hoy. Cada plato guarda qué incluye y con qué secos se puede pedir.
import { useState } from 'react'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useDatos, pedir } from '../servicios/api'

export default function PlatosDeHoy({ negocioId, alCambiar }) {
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
  const abrir = p => { setSeco(''); setForm(p ? { ...p } : { nombre: '', incluye: '', secos: [] }) }
  // Lo que quedó escrito sin tocar "Agregar" también cuenta.
  const secosDe = () => {
    const t = seco.trim()
    return t && !form.secos.some(s => s.toLowerCase() === t.toLowerCase()) ? [...form.secos, t] : form.secos
  }
  async function guardar(hoy) {
    const cuerpo = { nombre: form.nombre, incluye: form.incluye, secos: secosDe(), hoy }
    if (await mandar(form.id ? 'PUT' : 'POST', form.id ? `/menu-platos/${form.id}` : '/menu-platos', cuerpo)) setForm(null)
  }

  if (form) {
    return (
      <div className="plato-dia-form">
        <h3>{form.id ? 'Cambiar plato' : 'Plato nuevo'}</h3>
        <label className="campo-etiquetado"><span>Nombre</span>
          <input className="campo" placeholder="Ej. Sopa de guineo" value={form.nombre} maxLength={80} onChange={e => setForm({ ...form, nombre: e.target.value })} /></label>
        <label className="campo-etiquetado"><span>Qué incluye</span>
          <input className="campo" placeholder="Ej. arroz, ensalada y tajada" value={form.incluye} maxLength={200} onChange={e => setForm({ ...form, incluye: e.target.value })} /></label>
        <div className="campo-etiquetado"><span>Secos para escoger</span>
          <small className="tenue">Si trae dos o más, al pedirlo se pregunta cuál. Si no hay que escoger, déjalo vacío.</small>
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
        {form.id
          ? <button className="boton primario grande" disabled={ocupado || !form.nombre.trim()} onClick={() => guardar()}>Guardar</button>
          : <>
              <button className="boton primario grande" disabled={ocupado || !form.nombre.trim()} onClick={() => guardar(true)}>Guardar y ponerlo hoy</button>
              <button className="boton grande" disabled={ocupado || !form.nombre.trim()} onClick={() => guardar(false)}>Solo guardar en la lista</button>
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
      {datos.fijos?.length > 0 && <p className="tenue pequeño">📌 Todos los días va también: {datos.fijos.join(' · ')}</p>}
      <div className="platos-hoy-lista">
        {datos.platos.map(p => (
          <div key={p.id} className={`plato-hoy ${esHoy(p) ? 'activo' : ''}`}>
            <button className="plato-hoy-marcar" aria-pressed={esHoy(p)} disabled={ocupado} onClick={() => mandar('PUT', '/menu-platos/hoy', { id: p.id, hoy: !esHoy(p) })}>
              <span className="plato-hoy-check">{esHoy(p) && <Check size={16} />}</span>
              <span className="crece">
                <strong>{p.nombre}</strong>
                {p.incluye && <small>{p.incluye}</small>}
                {p.secos.length > 0 && <small>Seco: {p.secos.join(' o ').toLowerCase()}</small>}
              </span>
            </button>
            <button className="icono" onClick={() => abrir(p)} aria-label={`Cambiar ${p.nombre}`}><Pencil size={16} /></button>
          </div>
        ))}
      </div>
      <div className="fila envolver">
        <button className="boton chico" onClick={() => abrir(null)}><Plus size={14} /> Plato nuevo</button>
        {datos.de === 'lista' && datos.ciclo_hoy && <button className="boton chico" disabled={ocupado} onClick={() => mandar('PUT', '/menu-platos/hoy', { ciclo: true })}>Usar los del ciclo</button>}
      </div>
    </div>
  )
}
