import { useRef, useState } from 'react'
import Cabecera from '../componentes/Cabecera'
import { useNavigate } from 'react-router-dom'
import { Plus, X, QrCode, Camera, ImageOff, Trash2 } from 'lucide-react'
import { achicarFoto } from '../servicios/fotos'
import { useDatos, pedir } from '../servicios/api'
import { pesos, aNumero, conPuntos } from '../utils/formato'

// Configuración (Yoni): menú y mesas de cada negocio. Requiere señal.
export default function MenuMesas() {
  const navegar = useNavigate()
  const { datos: negocios } = useDatos('/negocios')
  const [negocioId, setNegocioId] = useState(null)
  const [pestana, setPestana] = useState('menu')
  const id = negocioId || negocios?.[0]?.id

  return (
    <>
      <Cabecera titulo="Menú y mesas" ayuda="menu" alVolver={() => navegar('/mas')} />
      <div className="chips desplazable">
        {(negocios || []).map(n => (
          <button key={n.id} className={`chip cuenta ${id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
            onClick={() => setNegocioId(n.id)}>{n.nombre}</button>
        ))}
      </div>
      <div className="segmentos dos">
        <button className={`segmento ${pestana === 'menu' ? 'activo' : ''}`} onClick={() => setPestana('menu')}>Menú</button>
        <button className={`segmento ${pestana === 'mesas' ? 'activo' : ''}`} onClick={() => setPestana('mesas')}>Mesas y zonas</button>
      </div>
      <button className="boton crece qr-acceso" onClick={() => navegar(`/menu/qr?negocio=${id}`)}><QrCode size={16} /> Códigos QR de las mesas</button>
      {id && (pestana === 'menu' ? <EditorMenu negocioId={id} key={'m' + id} /> : <EditorMesas negocioId={id} key={'t' + id} />)}
    </>
  )
}

const avisar = e => alert(e.message === 'Sin conexión' ? 'Necesitas señal para cambiar el menú o las mesas.' : e.message)

function EditorMenu({ negocioId }) {
  const { datos, recargar } = useDatos(`/menu?negocio_id=${negocioId}`)
  const [editando, setEditando] = useState(null) // plato o { nuevo: true, categoria_id }

  async function nuevaCategoria() {
    const nombre = prompt('Nombre de la categoría (ej. Entradas, Bebidas, Licores)')
    if (!nombre?.trim()) return
    const destino = confirm('¿Se prepara en la barra? (Aceptar = barra, Cancelar = cocina)') ? 'barra' : 'cocina'
    await pedir('POST', '/menu/categorias', { negocio_id: negocioId, nombre, destino }).catch(avisar)
    recargar()
  }

  async function quitarCategoria(c) {
    if (!confirm(`¿Quitar la categoría "${c.nombre}"? Sus platos quedan sin categoría.`)) return
    await pedir('PUT', `/menu/categorias/${c.id}`, { activo: false }).catch(avisar)
    recargar()
  }

  if (!datos) return <p className="tenue">Cargando…</p>
  const grupos = [
    ...datos.categorias.map(c => ({ cat: c, items: datos.items.filter(i => i.categoria_id === c.id) })),
    { cat: null, items: datos.items.filter(i => !datos.categorias.some(c => c.id === i.categoria_id)) },
  ].filter(g => g.cat || g.items.length)

  return (
    <>
      {grupos.map(g => (
        <section key={g.cat?.id || 'sin'} className="tarjeta">
          <div className="fila-titulo">
            <h3>{g.cat ? g.cat.nombre : 'Sin categoría'}{g.cat ? <span className="tenue"> · {g.cat.destino}</span> : null}</h3>
            {g.cat && <button className="icono" onClick={() => quitarCategoria(g.cat)} aria-label="Quitar categoría"><X size={16} /></button>}
          </div>
          {g.items.map(i => (
            <button key={i.id} className={`movimiento ${i.disponible ? '' : 'anulado-suave'}`} onClick={() => setEditando(i)}>
              {i.foto_url ? <img className="miniatura" src={i.foto_url} alt="" loading="lazy" /> : <span className="miniatura vacia"><Camera size={16} /></span>}
              <div className="crece"><strong>{i.nombre}</strong>{!i.disponible && <small>Agotado</small>}</div>
              <span>{pesos(i.precio)}</span>
            </button>
          ))}
          <button className="boton chico" onClick={() => setEditando({ nuevo: true, categoria_id: g.cat?.id || null })}>
            <Plus size={14} /> Agregar plato
          </button>
        </section>
      ))}
      <button className="boton grande" onClick={nuevaCategoria}><Plus size={16} /> Nueva categoría</button>
      {editando && (
        <EditarPlato plato={editando} categorias={datos.categorias} negocioId={negocioId}
          alCerrar={() => setEditando(null)} alGuardar={() => { setEditando(null); recargar() }} />
      )}
    </>
  )
}

function EditarPlato({ plato, categorias, negocioId, alCerrar, alGuardar }) {
  const [nombre, setNombre] = useState(plato.nombre || '')
  const [precio, setPrecio] = useState(plato.precio || 0)
  const [categoria, setCategoria] = useState(plato.categoria_id || null)
  const [disponible, setDisponible] = useState(plato.disponible ?? true)
  const [descripcion, setDescripcion] = useState(plato.descripcion || '')
  // undefined = sin cambios · null = quitarla · 'data:...' = foto nueva
  const [foto, setFoto] = useState(undefined)
  const [preparando, setPreparando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const selector = useRef(null)
  const vista = foto === undefined ? plato.foto_url : foto

  async function elegirFoto(e) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    setPreparando(true)
    try { setFoto(await achicarFoto(archivo)) } catch (err) { avisar(err) }
    setPreparando(false)
  }

  async function guardar() {
    if (!nombre.trim()) return alert('Escribe el nombre')
    const cuerpo = { nombre, precio, categoria_id: categoria, disponible, descripcion }
    setGuardando(true)
    try {
      const item = plato.nuevo
        ? await pedir('POST', '/menu/items', { ...cuerpo, negocio_id: negocioId })
        : await pedir('PUT', `/menu/items/${plato.id}`, cuerpo)
      if (foto) await pedir('PUT', `/menu/items/${item.id}/foto`, { imagen: foto })
      else if (foto === null && plato.foto_url) await pedir('DELETE', `/menu/items/${item.id}/foto`)
      alGuardar()
    } catch (e) { avisar(e) }
    setGuardando(false)
  }
  async function eliminar() {
    if (!confirm(`¿Quitar "${plato.nombre}" del menú?`)) return
    await pedir('PUT', `/menu/items/${plato.id}`, { activo: false }).then(alGuardar).catch(avisar)
  }

  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>{plato.nuevo ? 'Nuevo plato' : 'Editar plato'}</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className={`foto-plato ${vista ? 'con-foto' : ''}`}>
          {vista
            ? <img src={vista} alt={`Foto de ${nombre || 'el plato'}`} />
            : <button type="button" className="foto-vacia" onClick={() => selector.current.click()} disabled={preparando}>
                <Camera size={28} />
                <strong>{preparando ? 'Preparando la foto…' : 'Agregar foto'}</strong>
                <small>Toma una foto o elígela de la galería. Sale en el menú QR.</small>
              </button>}
          {vista && (
            <div className="foto-acciones">
              <button type="button" className="boton chico" onClick={() => selector.current.click()} disabled={preparando}>
                <Camera size={14} /> {preparando ? 'Preparando…' : 'Cambiar'}
              </button>
              <button type="button" className="boton chico" onClick={() => setFoto(null)}><Trash2 size={14} /> Quitar</button>
            </div>
          )}
          <input ref={selector} type="file" accept="image/*" hidden onChange={elegirFoto} />
        </div>
        {foto === null && plato.foto_url && <p className="tenue foto-nota"><ImageOff size={14} /> La foto se quita al guardar.</p>}
        <input className="campo" placeholder="Nombre" value={nombre} onChange={e => setNombre(e.target.value)} autoFocus={plato.nuevo} />
        <input className="campo" inputMode="numeric" placeholder="Precio" value={precio ? '$ ' + conPuntos(precio) : ''}
          onChange={e => setPrecio(aNumero(e.target.value))} />
        <input className="campo" placeholder="Descripción (opcional, para el menú QR)" value={descripcion} onChange={e => setDescripcion(e.target.value)} />
        <h3>Categoría</h3>
        <div className="chips">
          {categorias.map(c => (
            <button key={c.id} className={`chip ${categoria === c.id ? 'activo' : ''}`} onClick={() => setCategoria(c.id)}>{c.nombre}</button>
          ))}
        </div>
        <label className="interruptor">
          <input type="checkbox" checked={disponible} onChange={e => setDisponible(e.target.checked)} />
          <span>Disponible (si se acaba, apágalo)</span>
        </label>
        <button className="boton primario grande" onClick={guardar} disabled={guardando || preparando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        {!plato.nuevo && <button className="boton peligro grande" onClick={eliminar}>Quitar del menú</button>}
      </div>
    </div>
  )
}

function EditorMesas({ negocioId }) {
  const { datos, recargar } = useDatos(`/mesas?negocio_id=${negocioId}`)
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [zona, setZona] = useState(null)

  async function crearMesas() {
    if (!desde) return alert('Escribe el número (o el rango) de mesas')
    const cuerpo = /^\d+$/.test(desde) && /^\d+$/.test(hasta || '')
      ? { negocio_id: negocioId, desde: Number(desde), hasta: Number(hasta), zona_id: zona }
      : { negocio_id: negocioId, nombre: desde, zona_id: zona }
    await pedir('POST', '/mesas', cuerpo).then(() => { setDesde(''); setHasta(''); recargar() }).catch(avisar)
  }
  async function nuevaZona() {
    const nombre = prompt('Nombre de la zona (ej. VIP, General, Terraza)')
    if (!nombre?.trim()) return
    const minimo = aNumero(prompt('Consumo mínimo para reservar en esta zona (0 si no tiene)', '0') || '0')
    await pedir('POST', '/zonas', { negocio_id: negocioId, nombre, consumo_minimo: minimo }).catch(avisar)
    recargar()
  }
  async function editarZona(z) {
    const minimo = prompt(`Consumo mínimo de ${z.nombre}`, String(z.consumo_minimo))
    if (minimo === null) return
    await pedir('PUT', `/zonas/${z.id}`, { consumo_minimo: aNumero(minimo) }).catch(avisar)
    recargar()
  }
  async function editarMesa(m) {
    const nombre = prompt(`Nuevo nombre de la mesa ${m.nombre} (deja vacío para quitarla)`, m.nombre)
    if (nombre === null) return
    const cuerpo = nombre.trim() ? { nombre: nombre.trim() } : { activo: false }
    await pedir('PUT', `/mesas/${m.id}`, cuerpo).catch(avisar)
    recargar()
  }

  if (!datos) return <p className="tenue">Cargando…</p>
  const grupos = [
    ...datos.zonas.map(z => ({ zona: z, mesas: datos.mesas.filter(m => m.zona_id === z.id) })),
    { zona: null, mesas: datos.mesas.filter(m => !datos.zonas.some(z => z.id === m.zona_id)) },
  ]

  return (
    <>
      <section className="tarjeta">
        <div className="fila-titulo"><h3>Zonas</h3><button className="boton chico" onClick={nuevaZona}><Plus size={14} /> Zona</button></div>
        {datos.zonas.length === 0 && <p className="tenue">Sin zonas. En La Estación sirven para VIP, general, etc., con su consumo mínimo.</p>}
        {datos.zonas.map(z => (
          <button key={z.id} className="movimiento" onClick={() => editarZona(z)}>
            <div className="crece"><strong>{z.nombre}</strong></div>
            <span className="tenue">mínimo {pesos(z.consumo_minimo)}</span>
          </button>
        ))}
      </section>

      <section className="tarjeta">
        <h3>Agregar mesas</h3>
        <div className="fila">
          <input className="campo" placeholder="Desde (1) o nombre" value={desde} onChange={e => setDesde(e.target.value)} />
          <input className="campo" inputMode="numeric" placeholder="Hasta (12)" value={hasta} onChange={e => setHasta(e.target.value)} />
        </div>
        {datos.zonas.length > 0 && (
          <div className="chips">
            <button className={`chip ${zona === null ? 'activo' : ''}`} onClick={() => setZona(null)}>Sin zona</button>
            {datos.zonas.map(z => <button key={z.id} className={`chip ${zona === z.id ? 'activo' : ''}`} onClick={() => setZona(z.id)}>{z.nombre}</button>)}
          </div>
        )}
        <button className="boton primario" onClick={crearMesas}><Plus size={14} /> Crear</button>
      </section>

      {grupos.filter(g => g.mesas.length).map(g => (
        <section key={g.zona?.id || 'sin'} className="tarjeta">
          <h3>{g.zona?.nombre || 'Mesas'}</h3>
          <div className="mesas">
            {g.mesas.map(m => (
              <button key={m.id} className="mesa" onClick={() => editarMesa(m)}><strong>{m.nombre}</strong></button>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}
