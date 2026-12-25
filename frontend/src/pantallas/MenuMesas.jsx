import { useRef, useState } from 'react'
import Cabecera from '../componentes/Cabecera'
import { useNavigate } from 'react-router-dom'
import { Plus, X, QrCode, Camera, ImageOff, Trash2, ChefHat, Sparkles, ChevronDown } from 'lucide-react'
import { Hoja } from '../componentes/InventarioHojas'
import { ingredientesDeTexto } from '../servicios/platos'
import EnlaceCocina from '../componentes/EnlaceCocina'
import { achicarFoto } from '../servicios/fotos'
import { useDatos, pedir } from '../servicios/api'
import { pesos, aNumero, conPuntos } from '../utils/formato'

// Configuración: menú y mesas. Yoni ve todos los negocios; el encargado,
// solo el suyo (sin códigos QR ni enlace de cocina). Requiere señal.
export default function MenuMesas({ usuario }) {
  const navegar = useNavigate()
  const esAdmin = usuario?.rol === 'admin'
  const { datos: todos } = useDatos('/negocios')
  const negocios = esAdmin ? todos : (todos || []).filter(n => n.id === usuario?.negocio_id)
  const [negocioId, setNegocioId] = useState(null)
  const [pestana, setPestana] = useState('menu')
  const [cocina, setCocina] = useState(false)
  const id = esAdmin ? negocioId || negocios?.[0]?.id : usuario?.negocio_id
  const esDisco = (todos || []).find(n => n.id === id)?.tipo === 'discoteca'
  // El mesero solo marca lo que se acabó (y lo que volvió): no cambia precios, platos ni mesas.
  if (usuario?.rol === 'mesero') return (
    <>
      <Cabecera titulo="Agotados" ayuda="menu" alVolver={() => navegar('/mas')} />
      {id && <EditorMenu negocioId={id} soloAgotados key={'m' + id} />}
    </>
  )

  return (
    <>
      <Cabecera titulo="Menú y mesas" ayuda="menu" alVolver={() => navegar('/mas')} />
      {esAdmin && <div className="chips desplazable">
        {(negocios || []).map(n => (
          <button key={n.id} className={`chip cuenta ${id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
            onClick={() => setNegocioId(n.id)}>{n.nombre}</button>
        ))}
      </div>}
      <div className="segmentos">
        <button className={`segmento ${pestana === 'menu' ? 'activo' : ''}`} onClick={() => setPestana('menu')}>Menú</button>
        <button className={`segmento ${pestana === 'agotados' ? 'activo' : ''}`} onClick={() => setPestana('agotados')}>Agotados</button>
        <button className={`segmento ${pestana === 'mesas' ? 'activo' : ''}`} onClick={() => setPestana('mesas')}>Mesas</button>
      </div>
      {esAdmin && pestana !== 'agotados' && <div className="fila menu-accesos">
        <button className="boton crece qr-acceso" onClick={() => navegar(`/menu/qr?negocio=${id}`)}><QrCode size={16} /> Códigos QR</button>
        <button className="boton crece qr-acceso" onClick={() => setCocina(true)}><ChefHat size={16} /> Pantalla de cocina</button>
      </div>}
      {cocina && id && <EnlaceCocina negocio={(negocios || []).find(n => n.id === id)} alCerrar={() => setCocina(false)} />}
      {id && (pestana !== 'mesas' ? <EditorMenu negocioId={id} soloAgotados={pestana === 'agotados'} key={pestana + id} /> : <EditorMesas negocioId={id} key={'t' + id} conZonas={esAdmin || esDisco} />)}
    </>
  )
}

const avisar = e => alert(e.message === 'Sin conexión' ? 'Necesitas señal para cambiar el menú o las mesas.' : e.message)

function EditorMenu({ negocioId, soloAgotados }) {
  const { datos, recargar } = useDatos(`/menu?negocio_id=${negocioId}`)
  const [agotando, setAgotando] = useState(null) // id del plato con carnes o sabores
  const [editando, setEditando] = useState(null) // plato o { nuevo: true, categoria_id }

  async function cambiarAgotado(i) {
    if (!confirm(i.disponible ? `¿Se acabó ${i.nombre}? Queda como agotado.` : `¿Volvió ${i.nombre}? Queda disponible.`)) return
    await pedir('PUT', `/menu/items/${i.id}`, { disponible: !i.disponible }).then(recargar).catch(avisar)
  }

  async function nuevaCategoria() {
    const nombre = prompt('Nombre de la categoría (ej. Entradas, Bebidas, Licores)')
    if (!nombre?.trim()) return
    const destino = confirm('¿Se prepara en la barra? (Aceptar = barra, Cancelar = cocina)') ? 'barra' : 'cocina'
    await pedir('POST', '/menu/categorias', { negocio_id: negocioId, nombre, destino }).catch(avisar)
    recargar()
  }

  async function cambiarAdiciones(c) {
    const si = !c.adiciones
    if (si && !confirm(`¿Los productos de "${c.nombre}" se pueden sumar a cualquier plato de la cocina como adición (con su precio)?`)) return
    await pedir('PUT', `/menu/categorias/${c.id}`, { adiciones: si }).catch(avisar)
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

  const elAgotado = agotando && datos.items.find(i => i.id === agotando)

  return (
    <>
      {soloAgotados && <p className="tenue pequeño" style={{ margin: '0 4px 10px' }}>Toca un plato para marcar lo que se acabó o lo que volvió. En las bandejas escoges cuáles carnes.</p>}
      {elAgotado && <Agotar plato={elAgotado} recargar={recargar} alCerrar={() => setAgotando(null)} />}
      {grupos.map(g => (
        <section key={g.cat?.id || 'sin'} className="tarjeta">
          <div className="fila-titulo">
            <h3>{g.cat ? g.cat.nombre : 'Sin categoría'}{g.cat ? <span className="tenue"> · {g.cat.destino}</span> : null}</h3>
            {!soloAgotados && g.cat && g.cat.destino === 'cocina' && (
              <button className={`chip mini ${g.cat.adiciones ? 'activo' : ''}`} onClick={() => cambiarAdiciones(g.cat)}>
                {g.cat.adiciones ? '✓ Adiciones de los platos' : 'Usar como adiciones'}
              </button>
            )}
            {!soloAgotados && g.cat && <button className="icono" onClick={() => quitarCategoria(g.cat)} aria-label="Quitar categoría"><X size={16} /></button>}
          </div>
          {g.items.map(i => (
            <button key={i.id} className={`movimiento ${i.disponible ? '' : 'anulado-suave'}`} onClick={() => soloAgotados ? (opcionesQueSeAcaban(i).length ? setAgotando(i.id) : cambiarAgotado(i)) : setEditando(i)}>
              {i.foto_url ? <img className="miniatura" src={i.foto_url} alt="" loading="lazy" /> : <span className="miniatura vacia"><Camera size={16} /></span>}
              <div className="crece"><strong>{i.nombre}</strong>
                <small>{[!i.disponible && 'Agotado', seAcabo(i),
                  ...(soloAgotados ? [] : [
                  i.presentaciones?.length > 1 && i.presentaciones.map(p => p.nombre).join(' / '),
                  ...[...new Set((i.ingredientes || []).filter(g => g.tipo === 'opcion').map(g => g.grupo || 'Opción'))]
                    .map(gr => `${gr}: ${i.ingredientes.filter(g => g.tipo === 'opcion' && (g.grupo || 'Opción') === gr).length}`),
                  i.ingredientes?.some(g => g.tipo !== 'opcion') && `${i.ingredientes.filter(g => g.tipo !== 'opcion').length} ingrediente${i.ingredientes.filter(g => g.tipo !== 'opcion').length === 1 ? '' : 's'}`])].filter(Boolean).join(' · ')}</small></div>
              <span className={i.precio > 0 ? '' : 'falta-precio'}>{i.precio > 0 ? pesos(i.precio) : 'Falta precio'}</span>
            </button>
          ))}
          {!soloAgotados && <button className="boton chico" onClick={() => setEditando({ nuevo: true, categoria_id: g.cat?.id || null })}>
            <Plus size={14} /> Agregar plato
          </button>}
        </section>
      ))}
      {!soloAgotados && <button className="boton grande" onClick={nuevaCategoria}><Plus size={16} /> Nueva categoría</button>}
      {editando && (
        <EditarPlato plato={editando} categorias={datos.categorias} negocioId={negocioId}
          alCerrar={() => setEditando(null)} alGuardar={() => { setEditando(null); recargar() }} />
      )}
    </>
  )
}

// Lo que se puede acabar por separado: carnes, sabores, tamaños. "Con leche /
// sin leche" o "con aliños / normal" no se acaban.
function opcionesQueSeAcaban(p) {
  const pres = p.presentaciones || [], ops = (p.ingredientes || []).filter(g => g.tipo === 'opcion' && !/^(con |sin |normal$)/i.test(g.nombre.trim()))
  return [...(pres.length > 1 ? pres.map(x => ({ ...x, cual: { presentacion_id: x.id } })) : []), ...ops.map(x => ({ ...x, cual: { opcion_id: x.id } }))]
}
const seAcabo = p => {
  const l = opcionesQueSeAcaban(p).filter(x => x.agotado).map(x => x.nombre.replace(/^con (carne de )?/i, '').toLowerCase())
  return p.disponible && l.length > 0 && `Se acabó: ${l.join(', ')}`
}

// Marcar qué carnes o sabores hay hoy. Cada toque se guarda de una.
function Agotar({ plato, recargar, alCerrar }) {
  const [ocupado, setOcupado] = useState(false)
  const enviar = async (ruta, cuerpo) => {
    setOcupado(true)
    await pedir('PUT', `/menu/items/${plato.id}${ruta}`, cuerpo).then(recargar).catch(avisar)
    setOcupado(false)
  }
  return (
    <Hoja titulo={plato.nombre} alCerrar={alCerrar}>
      <p className="tenue pequeño">{plato.disponible ? 'Apaga lo que se acabó. No sale al tomar pedidos y en la carta no se puede pedir.' : 'Todo el plato está agotado.'}</p>
      {plato.disponible && opcionesQueSeAcaban(plato).map(x => (
        <label key={`${x.cual.presentacion_id || 'o'}${x.id}`} className={`interruptor agotar ${x.agotado ? 'no-hay' : ''}`}>
          <input type="checkbox" checked={!x.agotado} disabled={ocupado} onChange={() => enviar('/agotado', { ...x.cual, agotado: !x.agotado })} />
          <span>{x.nombre}</span>{x.agotado && <small>Agotado</small>}
        </label>
      ))}
      <button className="boton grande" disabled={ocupado} onClick={() => enviar('', { disponible: !plato.disponible })}>{plato.disponible ? 'Se acabó todo el plato' : 'Volvió: ponerlo disponible'}</button>
    </Hoja>
  )
}

function EditarPlato({ plato, categorias, negocioId, alCerrar, alGuardar }) {
  const [nombre, setNombre] = useState(plato.nombre || '')
  const [precio, setPrecio] = useState(plato.precio || 0)
  const [categoria, setCategoria] = useState(plato.categoria_id || null)
  const [disponible, setDisponible] = useState(plato.disponible ?? true)
  const [descripcion, setDescripcion] = useState(plato.descripcion || '')
  const [costoAfuera, setCostoAfuera] = useState(plato.costo_afuera || 0)
  const [fijoDia, setFijoDia] = useState(!!plato.fijo_dia)
  const [soloSopa, setSoloSopa] = useState(plato.precio_solo_sopa || 0)
  const [soloSeco, setSoloSeco] = useState(plato.precio_solo_seco || 0)
  const [preciosSecos, setPreciosSecos] = useState(plato.precios_secos || [])
  const [fijoTipo, setFijoTipo] = useState(plato.fijo_dia_tipo || null)
  const [conBebida, setConBebida] = useState(!!plato.incluye_bebida)
  // Presentaciones (Normal, Media…) e ingredientes: "en" = posiciones de las
  // presentaciones donde aplica (null = en todas).
  const [presentaciones, setPresentaciones] = useState(() => (plato.presentaciones || []).map(p => ({ ...p })))
  const [ingredientes, setIngredientes] = useState(() => (plato.ingredientes || []).map(g => ({
    nombre: g.nombre, tipo: g.tipo, precio: g.precio, grupo: g.grupo || '',
    en: g.presentaciones?.length ? g.presentaciones.map(id => (plato.presentaciones || []).findIndex(p => p.id === id)).filter(i => i >= 0) : null,
  })))
  const [nuevoIng, setNuevoIng] = useState('')
  const opcionesCambiaron = useRef(false)
  const cambiarOpciones = f => { opcionesCambiaron.current = true; f() }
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
    const conPres = presentaciones.filter(p => p.nombre.trim())
    const cuerpo = { nombre, precio: conPres[0]?.precio ?? precio, categoria_id: categoria, disponible, descripcion, costo_afuera: costoAfuera || null, incluye_bebida: conBebida, fijo_dia: fijoDia, ...(plato.es_menu_dia ? { precio_solo_sopa: soloSopa || null, precio_solo_seco: soloSeco || null, precios_secos: preciosSecos } : fijoDia && fijoTipo === 'sopa' ? { precio_solo_sopa: soloSopa || null } : {}), ...(fijoDia && fijoTipo ? { fijo_dia_tipo: fijoTipo } : {}) }
    setGuardando(true)
    try {
      const item = plato.nuevo
        ? await pedir('POST', '/menu/items', { ...cuerpo, negocio_id: negocioId })
        : await pedir('PUT', `/menu/items/${plato.id}`, cuerpo)
      if (opcionesCambiaron.current || plato.nuevo || /huevo/i.test(nombre + descripcion)) { // el servidor agrega cómo va el huevo
        // Las posiciones de presentaciones vacías se descartan: se reindexa.
        const vivas = presentaciones.map((p, i) => (p.nombre.trim() ? i : -1))
        const reindice = i => vivas.filter(v => v >= 0).indexOf(i)
        await pedir('PUT', `/menu/items/${item.id}/opciones`, {
          presentaciones: conPres.map(p => ({ id: p.id, nombre: p.nombre, precio: p.precio })),
          ingredientes: ingredientes.filter(g => g.nombre.trim()).map(g => ({
            nombre: g.nombre, tipo: g.tipo, precio: g.precio, grupo: g.grupo,
            presentaciones: g.en ? g.en.map(reindice).filter(i => i >= 0) : null,
          })),
        })
      }
      if (foto) await pedir('PUT', `/menu/items/${item.id}/foto`, { imagen: foto })
      else if (foto === null && plato.foto_url) await pedir('DELETE', `/menu/items/${item.id}/foto`)
      alGuardar()
    } catch (e) { avisar(e) }
    setGuardando(false)
  }
  function agregarIngredientes(texto) {
    const nuevos = ingredientesDeTexto(texto).filter(n => !ingredientes.some(g => g.tipo === 'quitar' && g.nombre.toLowerCase() === n.toLowerCase()))
    if (!nuevos.length) return
    cambiarOpciones(() => setIngredientes(l => [...l, ...nuevos.map(n => ({ nombre: n, tipo: 'quitar', precio: 0, en: null }))]))
    setNuevoIng('')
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
        {presentaciones.length === 0 && (
          <input className="campo" inputMode="numeric" placeholder="Precio" value={precio ? '$ ' + conPuntos(precio) : ''}
            onChange={e => setPrecio(aNumero(e.target.value))} />
        )}
        {plato.es_menu_dia && (<>
          <label className="campo-etiquetado">
            <span>Solo la sopa</span>
            <input className="campo" inputMode="numeric" placeholder="Igual al menú completo" value={soloSopa ? '$ ' + conPuntos(soloSopa) : ''}
              onChange={e => setSoloSopa(aNumero(e.target.value))} />
          </label>
          <label className="campo-etiquetado">
            <span>Solo el seco</span>
            <input className="campo" inputMode="numeric" placeholder="Igual al menú completo" value={soloSeco ? '$ ' + conPuntos(soloSeco) : ''}
              onChange={e => setSoloSeco(aNumero(e.target.value))} />
          </label>
          {(() => {
            const menu = presentaciones[0]?.precio || precio, suma = (soloSopa || menu) + (soloSeco || menu)
            return menu > 0 && suma !== menu && <p className="aviso pequeño">Sopa y seco suman $ {conPuntos(suma)}; el menú vale $ {conPuntos(menu)}.</p>
          })()}
          <div className="campo-etiquetado">
            <span>Secos con otro precio</span>
            {preciosSecos.map((x, k) => (
              <div key={k} className="fila">
                <input className="campo crece" placeholder="Ej. Tilapia" aria-label="Nombre del seco" value={x.nombre} onChange={e => setPreciosSecos(l => l.map((y, j) => (j === k ? { ...y, nombre: e.target.value } : y)))} />
                <input className="campo crece" inputMode="numeric" placeholder="$ precio" aria-label="Precio del seco" value={x.precio ? '$ ' + conPuntos(x.precio) : ''} onChange={e => setPreciosSecos(l => l.map((y, j) => (j === k ? { ...y, precio: aNumero(e.target.value) } : y)))} />
                <button type="button" className="icono" aria-label="Quitar ese precio" onClick={() => setPreciosSecos(l => l.filter((_, j) => j !== k))}><X size={18} /></button>
              </div>
            ))}
            <button type="button" className="boton chico" onClick={() => setPreciosSecos(l => [...l, { nombre: '', precio: 0 }])}>+ Agregar un seco</button>
          </div></>
        )}
        <input className="campo" placeholder="Descripción (opcional)" value={descripcion} onChange={e => setDescripcion(e.target.value)} />

        <Seccion titulo="Presentaciones" ejemplo="normal, media" resumen={lista(presentaciones)}>
        {presentaciones.map((p, k) => (
          <div key={k} className="fila opcion-fila">
            <input className="campo crece" placeholder={k === 0 ? 'Normal' : 'Media'} value={p.nombre}
              onChange={e => cambiarOpciones(() => setPresentaciones(l => l.map((x, j) => (j === k ? { ...x, nombre: e.target.value } : x))))} />
            <input className="campo precio-corto" inputMode="numeric" placeholder="$ precio" value={p.precio ? '$ ' + conPuntos(p.precio) : ''}
              onChange={e => cambiarOpciones(() => setPresentaciones(l => l.map((x, j) => (j === k ? { ...x, precio: aNumero(e.target.value) } : x))))} />
            <button className="icono" aria-label="Quitar presentación" onClick={() => cambiarOpciones(() => {
              setPresentaciones(l => l.filter((_, j) => j !== k))
              setIngredientes(l => l.map(g => (g.en ? { ...g, en: g.en.filter(i => i !== k).map(i => (i > k ? i - 1 : i)) } : g)))
            })}><X size={16} /></button>
          </div>
        ))}
        <button className="boton chico" onClick={() => cambiarOpciones(() => setPresentaciones(l => [
          ...l, ...(l.length === 0 ? [{ nombre: 'Normal', precio }] : []), { nombre: '', precio: 0 }]))}>
          <Plus size={14} /> Agregar
        </button>
        </Seccion>

        <Seccion titulo="Para elegir" ejemplo="sabor, carne" resumen={lista(ingredientes.filter(g => g.tipo === 'opcion'))}>
        <ListaOpciones ingredientes={ingredientes} cambiar={f => cambiarOpciones(() => setIngredientes(f))} />
        </Seccion>

        <Seccion titulo="Se puede quitar" ejemplo="cebolla" resumen={lista(ingredientes.filter(g => g.tipo === 'quitar'))}>
        <ListaIngredientes tipo="quitar" ingredientes={ingredientes} presentaciones={presentaciones}
          cambiar={f => cambiarOpciones(() => setIngredientes(f))} />
        <div className="fila opcion-fila">
          <input className="campo crece" placeholder="Cebolla, tomate…" value={nuevoIng}
            onChange={e => setNuevoIng(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); agregarIngredientes(nuevoIng) } }} />
          <button className="boton" onClick={() => agregarIngredientes(nuevoIng)} aria-label="Agregar ingrediente"><Plus size={16} /></button>
        </div>
        {descripcion && !ingredientes.some(g => g.tipo === 'quitar') && (
          <button className="boton chico" onClick={() => agregarIngredientes(descripcion)}>
            <Sparkles size={14} /> Sacarlos de la descripción
          </button>
        )}
        </Seccion>

        <Seccion titulo="Adiciones con precio" ejemplo="huevo, queso" resumen={lista(ingredientes.filter(g => g.tipo === 'extra'))}>
        <ListaIngredientes tipo="extra" ingredientes={ingredientes} presentaciones={presentaciones}
          cambiar={f => cambiarOpciones(() => setIngredientes(f))} />
        <button className="boton chico" onClick={() => cambiarOpciones(() => setIngredientes(l => [...l, { nombre: '', tipo: 'extra', precio: 0, en: null }]))}>
          <Plus size={14} /> Agregar
        </button>
        </Seccion>

        <Seccion titulo="Categoría" resumen={categorias.find(c => c.id === categoria)?.nombre} abierta={!categoria}>
        <div className="chips">
          {categorias.map(c => (
            <button key={c.id} className={`chip ${categoria === c.id ? 'activo' : ''}`} onClick={() => setCategoria(c.id)}>{c.nombre}</button>
          ))}
        </div>
        </Seccion>

        <Seccion titulo="Se compra afuera" ejemplo="el café" resumen={costoAfuera ? '$ ' + conPuntos(costoAfuera) : ''}>
          <input className="campo" inputMode="numeric" placeholder="$ lo que cuesta allá" aria-label="Costo de comprarlo afuera" value={costoAfuera ? '$ ' + conPuntos(costoAfuera) : ''}
            onChange={e => setCostoAfuera(aNumero(e.target.value))} />
        </Seccion>

        <label className="interruptor">
          <input type="checkbox" checked={disponible} onChange={e => setDisponible(e.target.checked)} />
          <span>Disponible</span>
        </label>
        <label className="interruptor">
          <input type="checkbox" checked={conBebida} onChange={e => setConBebida(e.target.checked)} />
          <span>Incluye la bebida del día</span>
        </label>
        <label className="interruptor">
          <input type="checkbox" checked={fijoDia} onChange={e => setFijoDia(e.target.checked)} />
          <span>Fijo en el menú del día</span>
        </label>
        {fijoDia && (
          <div className="chips">
            {[['sopa', '🍲 Con las sopas'], ['seco', '🍽️ Con los secos']].map(([k, t]) => (
              <button key={k} type="button" className={`chip ${fijoTipo === k ? 'activo' : ''}`} aria-pressed={fijoTipo === k} onClick={() => setFijoTipo(k)}>{t}</button>
            ))}
          </div>
        )}
        {fijoDia && fijoTipo === 'sopa' && (
          <label className="campo-etiquetado">
            <span>Precio sin seco</span>
            <input className="campo" inputMode="numeric" placeholder="Igual al precio" value={soloSopa ? '$ ' + conPuntos(soloSopa) : ''}
              onChange={e => setSoloSopa(aNumero(e.target.value))} />
          </label>
        )}
        <button className="boton primario grande" onClick={guardar} disabled={guardando || preparando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        {!plato.nuevo && <button className="boton peligro grande" onClick={eliminar}>Quitar del menú</button>}
      </div>
    </div>
  )
}

const lista = l => l.map(x => x.nombre.trim()).filter(Boolean).join(', ')

// Un renglón con lo que ya tiene; al tocarlo se abre para editarlo.
function Seccion({ titulo, resumen, ejemplo = '', abierta = false, children }) {
  return (
    <details className="seccion-plato" open={abierta || undefined}>
      <summary><strong>{titulo}</strong><small className={`crece ${resumen ? '' : 'ejemplo'}`}>{resumen || (ejemplo && `ej. ${ejemplo}`)}</small><ChevronDown size={18} /></summary>
      <div>{children}</div>
    </details>
  )
}

// Grupos de opciones (Sabor: mora, lulo…). Van en la misma lista de
// ingredientes con tipo 'opcion' y el nombre del grupo.
const SUGERENCIAS_GRUPO = ['Sabor', 'Proteína', 'Término', 'Acompañante']
function ListaOpciones({ ingredientes, cambiar }) {
  const grupos = [...new Set(ingredientes.filter(g => g.tipo === 'opcion').map(g => g.grupo ?? ''))]
  const poner = (k, c) => cambiar(l => l.map((g, j) => (j === k ? { ...g, ...c } : g)))
  const renombrar = (viejo, nuevo) => cambiar(l => l.map(g => (g.tipo === 'opcion' && (g.grupo ?? '') === viejo ? { ...g, grupo: nuevo } : g)))
  const otraOpcion = grupo => cambiar(l => {
    // Se pone justo después de la última del grupo.
    let k = -1
    l.forEach((g, j) => { if (g.tipo === 'opcion' && (g.grupo ?? '') === grupo) k = j })
    const n = [...l]
    n.splice(k + 1, 0, { nombre: '', tipo: 'opcion', precio: 0, grupo, en: null })
    return n
  })
  const nuevoGrupo = () => {
    const usado = new Set(grupos.map(g => g.toLowerCase()))
    const nombre = SUGERENCIAS_GRUPO.find(g => !usado.has(g.toLowerCase())) || `Opción ${grupos.length + 1}`
    cambiar(l => [...l, { nombre: '', tipo: 'opcion', precio: 0, grupo: nombre, en: null }])
  }
  return (
    <>
      {grupos.map(grupo => (
        <div key={grupo} className="grupo-opciones">
          <div className="fila opcion-fila">
            <input className="campo crece grupo-nombre" value={grupo} placeholder="Nombre del grupo (ej. Sabor)"
              onChange={e => renombrar(grupo, e.target.value)} aria-label="Nombre del grupo" />
            <button className="icono" aria-label="Quitar el grupo" onClick={() => cambiar(l => l.filter(g => !(g.tipo === 'opcion' && (g.grupo ?? '') === grupo)))}><X size={16} /></button>
          </div>
          {ingredientes.map((g, k) => (g.tipo !== 'opcion' || (g.grupo ?? '') !== grupo) ? null : (
            <div key={k} className="fila opcion-fila">
              <input className="campo crece" value={g.nombre} placeholder={grupo.toLowerCase().startsWith('prote') ? 'Res' : 'Mora'}
                onChange={e => poner(k, { nombre: e.target.value })} />
              <input className="campo precio-corto" inputMode="numeric" placeholder="+ $" value={g.precio ? '$ ' + conPuntos(g.precio) : ''}
                onChange={e => poner(k, { precio: aNumero(e.target.value) })} />
              <button className="icono" aria-label="Quitar opción" onClick={() => cambiar(l => l.filter((_, j) => j !== k))}><X size={16} /></button>
            </div>
          ))}
          <button className="boton chico" onClick={() => otraOpcion(grupo)}><Plus size={14} /> Otra opción</button>
        </div>
      ))}
      <button className="boton chico" onClick={nuevoGrupo}><Plus size={14} /> {grupos.length ? 'Otro grupo' : 'Agregar'}</button>
    </>
  )
}

// Filas de ingredientes (para quitar) o adiciones (con precio). Si el plato
// tiene varias presentaciones, cada uno dice en cuáles aplica.
function ListaIngredientes({ tipo, ingredientes, presentaciones, cambiar }) {
  const pres = presentaciones.map((p, i) => ({ ...p, i })).filter(p => p.nombre.trim())
  const poner = (k, c) => cambiar(l => l.map((g, j) => (j === k ? { ...g, ...c } : g)))
  return ingredientes.map((g, k) => g.tipo !== tipo ? null : (
    <div key={k} className="ingrediente-fila">
      <div className="fila opcion-fila">
        <input className="campo crece" value={g.nombre} placeholder={tipo === 'extra' ? 'Huevo adicional' : 'Cebolla'}
          onChange={e => poner(k, { nombre: e.target.value })} />
        {tipo === 'extra' && (
          <input className="campo precio-corto" inputMode="numeric" placeholder="$ precio" value={g.precio ? '$ ' + conPuntos(g.precio) : ''}
            onChange={e => poner(k, { precio: aNumero(e.target.value) })} />
        )}
        <button className="icono" aria-label="Quitar" onClick={() => cambiar(l => l.filter((_, j) => j !== k))}><X size={16} /></button>
      </div>
      {pres.length > 1 && (
        <div className="chips ingrediente-en">
          <small className="tenue">Va en:</small>
          {pres.map(p => {
            const activa = !g.en || g.en.includes(p.i)
            return (
              <button key={p.i} className={`chip mini ${activa ? 'activo' : ''}`} onClick={() => {
                const actual = g.en || pres.map(x => x.i)
                const en = activa ? actual.filter(i => i !== p.i) : [...actual, p.i]
                poner(k, { en: en.length === pres.length || en.length === 0 ? null : en })
              }}>{p.nombre}</button>
            )
          })}
        </div>
      )}
    </div>
  ))
}

function EditorMesas({ negocioId, conZonas = true }) {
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
      {conZonas && <section className="tarjeta">
        <div className="fila-titulo"><h3>Zonas</h3><button className="boton chico" onClick={nuevaZona}><Plus size={14} /> Zona</button></div>
        {datos.zonas.length === 0 && <p className="tenue">Sin zonas. En La Estación sirven para VIP, general, etc., con su consumo mínimo.</p>}
        {datos.zonas.map(z => (
          <button key={z.id} className="movimiento" onClick={() => editarZona(z)}>
            <div className="crece"><strong>{z.nombre}</strong></div>
            <span className="tenue">mínimo {pesos(z.consumo_minimo)}</span>
          </button>
        ))}
      </section>}

      <section className="tarjeta">
        <h3>Agregar mesas</h3>
        <div className="fila">
          <input className="campo" placeholder="Desde (1) o nombre" value={desde} onChange={e => setDesde(e.target.value)} />
          <input className="campo" inputMode="numeric" placeholder="Hasta (12)" value={hasta} onChange={e => setHasta(e.target.value)} />
        </div>
        {conZonas && datos.zonas.length > 0 && (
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
