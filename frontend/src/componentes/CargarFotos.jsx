import { useRef, useState } from 'react'
import { Check, ImagePlus, X } from 'lucide-react'
import { Hoja } from './InventarioHojas'
import { achicarFoto } from '../servicios/fotos'
import { pedir } from '../servicios/api'

const limpio = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// El plato que dice el nombre del archivo ("mondongo.jpg", "Cazuela (2).png").
// Gana el nombre más largo: "porcion de arroz" antes que "arroz".
export function platoDeArchivo(archivo, platos) {
  const a = ` ${limpio(archivo.replace(/\.[a-z0-9]+$/i, ''))} `
  return platos.filter(p => limpio(p.nombre) && a.includes(` ${limpio(p.nombre)} `))
    .sort((x, y) => limpio(y.nombre).length - limpio(x.nombre).length)[0] || null
}

// Muchas fotos de una vez: se escogen todas juntas y a cada una se le dice de
// qué plato es (si el archivo se llama como el plato, ya queda puesto).
export default function CargarFotos({ categorias, platos, alCerrar, alGuardar }) {
  const selector = useRef(null)
  const [fotos, setFotos] = useState([]) // { k, imagen, plato_id, error }
  const [preparando, setPreparando] = useState(0)
  const [guardando, setGuardando] = useState(null) // cuántas van
  const faltan = platos.filter(p => !p.foto_url && !fotos.some(f => f.plato_id === p.id))
  const listas = fotos.filter(f => f.plato_id)
  const poner = (k, cambio) => setFotos(fs => fs.map(f => (f.k === k ? { ...f, ...cambio } : f)))

  async function escoger(e) {
    const archivos = [...e.target.files]
    e.target.value = ''
    const malas = []
    setPreparando(archivos.length)
    // De a una: achicar varias fotos grandes a la vez tumba los celulares sencillos.
    for (const a of archivos) {
      try {
        const imagen = await achicarFoto(a)
        setFotos(fs => {
          const p = platoDeArchivo(a.name, platos)
          return [...fs, { k: `${a.name}-${a.size}-${fs.length}-${Date.now()}`, imagen, plato_id: p && !fs.some(f => f.plato_id === p.id) ? p.id : null }]
        })
      } catch { malas.push(a.name) }
      setPreparando(n => n - 1)
    }
    setPreparando(0)
    if (malas.length) alert(`No se pudieron leer: ${malas.join(', ')}`)
  }

  async function guardar() {
    const cambian = listas.map(f => platos.find(p => p.id === f.plato_id)).filter(p => p?.foto_url)
    if (cambian.length && !confirm(`Ya tenían foto y se cambia: ${cambian.map(p => p.nombre).join(', ')}. ¿Seguir?`)) return
    let fallas = 0
    for (const [i, f] of listas.entries()) {
      setGuardando(i + 1)
      try { await pedir('PUT', `/menu/items/${f.plato_id}/foto`, { imagen: f.imagen }); setFotos(fs => fs.filter(x => x.k !== f.k)) }
      catch (e) { fallas++; poner(f.k, { error: e.message }) }
    }
    setGuardando(null)
    alGuardar()
    if (fallas) alert(`${fallas === 1 ? 'Una foto no se guardó' : `${fallas} fotos no se guardaron`}. Quedaron aquí para volver a intentar.`)
    else if (listas.length === fotos.length) alCerrar()
  }
  const cerrar = () => { if (guardando || (fotos.length && !confirm('¿Salir sin guardar estas fotos?'))) return; alCerrar() }

  return (
    <Hoja titulo="Fotos del menú" alCerrar={cerrar}>
      <p className="tenue pequeño">Escoge varias a la vez y di de qué plato es cada una. Si el archivo se llama como el plato, queda puesto solo.</p>
      <input ref={selector} type="file" accept="image/*" multiple hidden onChange={escoger} />
      <button className="boton grande" disabled={preparando > 0 || !!guardando} onClick={() => selector.current.click()}>
        <ImagePlus size={18} /> {preparando ? `Preparando… faltan ${preparando}` : fotos.length ? 'Agregar más fotos' : 'Escoger fotos'}
      </button>
      <div className="cargar-fotos">
        {fotos.map(f => (
          <div key={f.k} className={`cargar-foto ${f.plato_id ? 'puesta' : ''}`}>
            <img src={f.imagen} alt="" />
            <button className="quitar" aria-label="Quitar esta foto" disabled={!!guardando} onClick={() => setFotos(fs => fs.filter(x => x.k !== f.k))}><X size={16} /></button>
            <select aria-label="¿De qué plato es?" value={f.plato_id || ''} disabled={!!guardando} onChange={e => poner(f.k, { plato_id: Number(e.target.value) || null, error: null })}>
              <option value="">¿Qué plato es?</option>
              {[...categorias, { id: null, nombre: 'Sin categoría' }].map(c => {
                const suyos = platos.filter(p => (c.id ? p.categoria_id === c.id : !categorias.some(x => x.id === p.categoria_id)))
                return suyos.length > 0 && (
                  <optgroup key={c.id || 'sin'} label={c.nombre}>
                    {suyos.map(p => <option key={p.id} value={p.id} disabled={fotos.some(x => x !== f && x.plato_id === p.id)}>{p.nombre}{p.foto_url ? ' (ya tiene)' : ''}</option>)}
                  </optgroup>
                )
              })}
            </select>
            {f.error && <small className="aviso-texto">{f.error}</small>}
          </div>
        ))}
      </div>
      {fotos.length > 0 && (
        <button className="boton primario grande" disabled={!listas.length || !!guardando || preparando > 0} onClick={guardar}>
          <Check size={18} /> {guardando ? `Guardando ${guardando}…` : listas.length ? `Guardar ${listas.length} foto${listas.length === 1 ? '' : 's'}` : 'Di de qué plato es cada una'}
        </button>
      )}
      {faltan.length > 0 && (
        <details className="faltan-fotos">
          <summary>{faltan.length} sin foto</summary>
          <p className="tenue pequeño">{faltan.map(p => p.nombre).join(' · ')}</p>
        </details>
      )}
    </Hoja>
  )
}
