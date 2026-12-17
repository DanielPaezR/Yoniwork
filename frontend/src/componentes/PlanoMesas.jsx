// Plano del salón visto desde arriba: cada mesa es un cuadro con el color de
// su estado, y alrededor lo que sirve para ubicarse (ventanas, postes,
// cuadros, ventilador, barra…), porque en El Mirador las mesas se llaman por
// lo que tienen cerca: "Loro", "Ventana 2", "Poste 1". Todo se acomoda con
// el dedo; las posiciones van en % del plano, así se ve igual en cualquier
// pantalla.
import { useMemo, useRef, useState } from 'react'
import { Move, Check, X, LayoutGrid, List, Plus, Trash2, RotateCw, Maximize2, Minimize2 } from 'lucide-react'
import { pedir, uuid } from '../servicios/api'
import { totalDe } from '../servicios/caja'
import { pesosCorto } from '../utils/formato'

const TAMANOS = { chica: 14, normal: 18, grande: 24 }
const FORMAS = [['cuadrada', 'Cuadrada'], ['redonda', 'Redonda'], ['larga', 'Larga'], ['alta', 'Alta']]
// El plano es 3 de ancho por 4 de alto: un cuadrado mide en alto 3/4 de su ancho en %.
const ALTO_DE = 0.75

// Lo que no es mesa: tamaño inicial en % (ancho, alto) y cómo se ve.
export const ELEMENTOS = {
  ventana: { nombre: 'Ventana', icono: '🪟', ancho: 30, alto: 2.5 },
  poste: { nombre: 'Poste', icono: '', ancho: 5, alto: 3.75 },
  cuadro: { nombre: 'Cuadro', icono: '🖼️', ancho: 12, alto: 2.5 },
  ventilador: { nombre: 'Ventilador', icono: '✣', ancho: 10, alto: 7.5 },
  barra: { nombre: 'Barra', icono: '', ancho: 40, alto: 6 },
  puerta: { nombre: 'Entrada', icono: '🚪', ancho: 16, alto: 2.5 },
  planta: { nombre: 'Planta', icono: '🪴', ancho: 7, alto: 5 },
  cocina: { nombre: 'Cocina', icono: '🍳', ancho: 30, alto: 10 },
  pared: { nombre: 'Pared', icono: '', ancho: 40, alto: 1.5 },
  texto: { nombre: 'Letrero', icono: '', ancho: 22, alto: 4 },
}

// Estados de una mesa, del más urgente al más tranquilo.
export const ESTADOS = {
  listo: { nombre: 'Listo para llevar', corto: '🔔 Llevar' },
  llama: { nombre: 'Llaman o pidieron', corto: '🙋' },
  cocina: { nombre: 'Esperando la comida', corto: '🍳' },
  atender: { nombre: 'Sentados, sin pedir', corto: 'Por pedir' },
  comiendo: { nombre: 'Atendida', corto: '' },
  limpiar: { nombre: 'Por limpiar', corto: '🧹 Limpiar' },
  libre: { nombre: 'Libre', corto: 'libre' },
}

function medidas(forma, base) {
  return { ancho: base * (forma === 'larga' ? 1.8 : 1), alto: base * ALTO_DE * (forma === 'alta' ? 1.8 : 1) }
}
const baseDe = m => (m.forma === 'larga' ? m.ancho / 1.8 : m.ancho)
const tamanoDe = m => Object.entries(TAMANOS).reduce((a, [k, v]) => (Math.abs(v - baseDe(m)) < Math.abs(TAMANOS[a] - baseDe(m)) ? k : a), 'normal')
const redondo = v => Math.round(v * 2) / 2

// Las mesas que nunca se han acomodado salen en cuadrícula.
function conPosicion(mesas) {
  let auto = 0
  return mesas.map(m => {
    if (m.pos_x != null && m.pos_y != null) {
      const f = m.forma || 'cuadrada'
      const d = medidas(f, TAMANOS.normal)
      return { ...m, forma: f, ancho: m.ancho || d.ancho, alto: m.alto || d.alto }
    }
    const i = auto++
    return { ...m, forma: 'cuadrada', pos_x: 5 + (i % 4) * 23.5, pos_y: 8 + Math.floor(i / 4) * 18, ...medidas('cuadrada', TAMANOS.normal) }
  })
}

const minutos = f => Math.max(0, Math.floor((Date.now() - new Date(f)) / 60000))
const tiempo = m => (m == null ? '' : m < 60 ? `${m}′` : m < 24 * 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${Math.floor(m / 1440)}d`)

// Qué le pasa a cada mesa ahora mismo.
export function estadoMesa(m, cuentas, llamados = []) {
  const c = cuentas.find(x => x.mesa_id === m.id || (x.mesas_unidas || []).includes(m.id))
  const principal = c && c.mesa_id !== m.id ? c.mesa_id : null
  if (!c) return { estado: m.por_limpiar ? 'limpiar' : 'libre', c: null }
  const items = c.items.filter(i => i.menu_item_id)
  const ll = llamados.filter(l => l.mesa_id === c.mesa_id || (c.mesas_unidas || []).includes(l.mesa_id))
  const enCocina = items.filter(i => i.estado === 'pendiente')
  const info = {
    c, principal,
    total: totalDe(c),
    cocina: enCocina.reduce((a, i) => a + i.cantidad, 0),
    llamado: ll.find(l => l.motivo === 'cuenta') ? 'cuenta' : ll.length ? 'mesero' : null,
    qr: c.por_confirmar > 0,
  }
  if (items.some(i => i.estado === 'listo')) return { ...info, estado: 'listo' }
  if (info.llamado || info.qr) return { ...info, estado: 'llama', min: minutos((ll[0] || c).creado_en || c.abierta_en) }
  if (enCocina.length) {
    const viejo = enCocina.reduce((a, i) => (i.creado_en && (!a || i.creado_en < a) ? i.creado_en : a), null)
    return { ...info, estado: 'cocina', min: viejo ? minutos(viejo) : null }
  }
  if (!items.length) return { ...info, estado: 'atender', min: minutos(c.abierta_en) }
  return { ...info, estado: 'comiendo', min: minutos(c.abierta_en) }
}

function textoEstado(e) {
  if (e.estado === 'libre') return 'libre'
  if (e.estado === 'limpiar') return '🧹 limpiar'
  if (e.estado === 'listo') return '🔔 llevar'
  if (e.estado === 'llama') return e.llamado === 'cuenta' ? '🧾 cuenta' : e.qr && !e.llamado ? 'QR' : '🙋 llama'
  if (e.estado === 'cocina') return `🍳${e.cocina} · ${tiempo(e.min ?? 0)}`
  if (e.estado === 'atender') return `pedir · ${tiempo(e.min)}`
  return pesosCorto(e.total)
}

export default function PlanoMesas({ negocioId, mesas, cuentas, llamados, alTocar, alGuardar }) {
  const [vista, setVista] = useState(() => { try { return localStorage.getItem('caja_vista') || 'plano' } catch { return 'plano' } })
  const [zonaId, setZonaId] = useState(null)
  const [editando, setEditando] = useState(null) // { mesas, elementos } mientras se acomoda
  const [elegida, setElegida] = useState(null) // 'm<id>' o 'e<clave>'
  const [guardando, setGuardando] = useState(false)
  const plano = useRef(null)
  const arrastre = useRef(null)

  const zonas = useMemo(() => {
    if (!mesas) return []
    const z = mesas.zonas.map(z => ({ id: z.id, nombre: z.nombre, minimo: z.consumo_minimo, mesas: mesas.mesas.filter(m => m.zona_id === z.id) }))
    const otras = mesas.mesas.filter(m => !m.zona_id || !mesas.zonas.some(x => x.id === m.zona_id))
    if (otras.length || !z.length) z.push({ id: 0, nombre: z.length ? 'Otras' : 'Salón', mesas: otras })
    return z.filter(g => g.mesas.length || g.id === 0)
  }, [mesas])

  if (!mesas) return null
  const zona = zonas.find(z => z.id === zonaId) || zonas[0]
  const elementosZona = (mesas.elementos || []).filter(e => (e.zona_id || 0) === (zona.id || 0)).map(e => ({ ...e, clave: String(e.id) }))
  const lista = editando?.mesas || conPosicion(zona.mesas)
  const elementos = editando?.elementos || elementosZona
  const estados = Object.fromEntries(lista.map(m => [m.id, editando ? { estado: 'libre' } : estadoMesa(m, cuentas, llamados)]))
  const nombreDe = id => mesas.mesas.find(x => x.id === id)?.nombre
  const cambiarVista = v => { setVista(v); try { localStorage.setItem('caja_vista', v) } catch {} }

  // Cuántas mesas hay en cada estado (para la leyenda).
  const cuenta = {}
  for (const m of lista) cuenta[estados[m.id].estado] = (cuenta[estados[m.id].estado] || 0) + 1

  // ---- acomodar ----
  function empezar() {
    setEditando({ mesas: conPosicion(zona.mesas), elementos: elementosZona })
    setElegida(null)
    setTimeout(() => plano.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  function cancelar() { setEditando(null); setElegida(null) }
  const cambiarMesa = (id, cambio) => setEditando(ed => ({ ...ed, mesas: ed.mesas.map(m => (m.id === id ? { ...m, ...cambio } : m)) }))
  const cambiarElemento = (clave, cambio) => setEditando(ed => ({ ...ed, elementos: ed.elementos.map(e => (e.clave === clave ? { ...e, ...cambio } : e)) }))

  function abajo(ev, clave, obj) {
    if (!editando) return
    ev.preventDefault()
    ev.stopPropagation()
    const r = plano.current.getBoundingClientRect()
    arrastre.current = { clave, dx: (ev.clientX - r.left) / r.width * 100 - obj.pos_x, dy: (ev.clientY - r.top) / r.height * 100 - obj.pos_y }
    ev.currentTarget.setPointerCapture?.(ev.pointerId)
    setElegida(clave)
  }
  function mover(ev) {
    const a = arrastre.current
    if (!a) return
    const r = plano.current.getBoundingClientRect()
    const esMesa = a.clave[0] === 'm'
    const obj = esMesa ? editando.mesas.find(m => 'm' + m.id === a.clave) : editando.elementos.find(e => 'e' + e.clave === a.clave)
    if (!obj) return
    const x = redondo(Math.min(100 - obj.ancho, Math.max(0, (ev.clientX - r.left) / r.width * 100 - a.dx)))
    const y = redondo(Math.min(100 - obj.alto, Math.max(0, (ev.clientY - r.top) / r.height * 100 - a.dy)))
    if (esMesa) cambiarMesa(obj.id, { pos_x: x, pos_y: y })
    else cambiarElemento(obj.clave, { pos_x: x, pos_y: y })
  }
  const soltar = () => { arrastre.current = null }

  function forma(m, f) {
    const d = medidas(f, TAMANOS[tamanoDe(m)])
    cambiarMesa(m.id, { forma: f, ...d, pos_x: Math.min(m.pos_x, 100 - d.ancho), pos_y: Math.min(m.pos_y, 100 - d.alto) })
  }
  function tamano(m, t) {
    const d = medidas(m.forma, TAMANOS[t])
    cambiarMesa(m.id, { ...d, pos_x: Math.min(m.pos_x, 100 - d.ancho), pos_y: Math.min(m.pos_y, 100 - d.alto) })
  }
  function nuevaMesa() {
    const nombre = prompt('¿Cómo le dicen a esta mesa? (ej: Loro, Ventana 2, Centro)')
    if (!nombre?.trim()) return
    const id = 'n' + uuid()
    setEditando(ed => ({ ...ed, mesas: [...ed.mesas, { id, nuevo: true, nombre: nombre.trim().slice(0, 30), forma: 'cuadrada', pos_x: 41, pos_y: 43, ...medidas('cuadrada', TAMANOS.normal) }] }))
    setElegida('m' + id)
  }
  function nuevoElemento(tipo) {
    const t = ELEMENTOS[tipo]
    const clave = 'n' + uuid()
    const etiqueta = tipo === 'texto' ? prompt('¿Qué dice el letrero?') : ['cuadro', 'poste', 'ventana'].includes(tipo) ? t.nombre : t.nombre
    if (tipo === 'texto' && !etiqueta?.trim()) return
    setEditando(ed => ({ ...ed, elementos: [...ed.elementos, { clave, tipo, etiqueta, pos_x: 50 - t.ancho / 2, pos_y: 50 - t.alto / 2, ancho: t.ancho, alto: t.alto }] }))
    setElegida('e' + clave)
  }
  function quitarMesa(m) {
    if (estadoMesa(m, cuentas).c) return alert('Esa mesa tiene una cuenta abierta. Cóbrala o muévela primero.')
    if (!confirm(`¿Quitar la mesa ${m.nombre} del plano?`)) return
    setEditando(ed => ({ ...ed, mesas: m.nuevo ? ed.mesas.filter(x => x.id !== m.id) : ed.mesas.map(x => (x.id === m.id ? { ...x, quitar: true } : x)) }))
    setElegida(null)
  }
  function girar(e) {
    const ancho = Math.min(100, e.alto / ALTO_DE), alto = Math.min(100, e.ancho * ALTO_DE)
    cambiarElemento(e.clave, { ancho, alto, pos_x: Math.min(e.pos_x, 100 - ancho), pos_y: Math.min(e.pos_y, 100 - alto) })
  }
  function escalar(e, f) {
    const ancho = Math.min(100, Math.max(2, e.ancho * f)), alto = Math.min(100, Math.max(1.5, e.alto * f))
    cambiarElemento(e.clave, { ancho, alto, pos_x: Math.min(e.pos_x, 100 - ancho), pos_y: Math.min(e.pos_y, 100 - alto) })
  }

  async function guardar() {
    setGuardando(true)
    try {
      await pedir('POST', '/mesas/plano', {
        negocio_id: negocioId,
        zona_id: zona.id || null,
        mesas: editando.mesas.map(m => ({
          id: m.nuevo ? undefined : m.id, nuevo: !!m.nuevo, quitar: !!m.quitar, nombre: m.nombre,
          pos_x: m.pos_x, pos_y: m.pos_y, ancho: m.ancho, alto: m.alto, forma: m.forma,
        })),
        elementos: editando.elementos.map(({ tipo, etiqueta, pos_x, pos_y, ancho, alto }) => ({ tipo, etiqueta, pos_x, pos_y, ancho, alto })),
      })
      setEditando(null)
      setElegida(null)
      alGuardar?.()
    } catch (e) {
      alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar el plano.' : e.message)
    }
    setGuardando(false)
  }

  const selMesa = editando && elegida?.[0] === 'm' ? editando.mesas.find(m => 'm' + m.id === elegida) : null
  const selElem = editando && elegida?.[0] === 'e' ? editando.elementos.find(e => 'e' + e.clave === elegida) : null
  const visibles = lista.filter(m => !m.quitar)

  return (
    <section className="tarjeta plano-tarjeta">
      <div className="fila-titulo">
        {zonas.length > 1 ? (
          <div className="chips desplazable sin-margen">
            {zonas.map(z => (
              <button key={z.id} className={`chip ${z.id === zona.id ? 'activo' : ''}`} disabled={!!editando}
                onClick={() => setZonaId(z.id)}>{z.nombre}</button>
            ))}
          </div>
        ) : <h3>{zona.nombre}</h3>}
        {!editando && (
          <div className="segmentos mini">
            <button className={`segmento ${vista === 'plano' ? 'activo' : ''}`} onClick={() => cambiarVista('plano')} aria-label="Ver plano"><LayoutGrid size={15} /></button>
            <button className={`segmento ${vista === 'lista' ? 'activo' : ''}`} onClick={() => cambiarVista('lista')} aria-label="Ver lista"><List size={15} /></button>
          </div>
        )}
      </div>
      {zona.minimo > 0 && <small className="tenue">Consumo mínimo {pesosCorto(zona.minimo)}</small>}

      {!editando && visibles.length > 0 && (
        <div className="estados-resumen">
          {Object.keys(ESTADOS).filter(k => cuenta[k]).map(k => (
            <span key={k} className={`estado-chip e-${k}`}><i />{cuenta[k]} {ESTADOS[k].nombre.toLowerCase()}</span>
          ))}
        </div>
      )}

      {!editando && !visibles.length && (
        <p className="tenue">Aún no hay mesas. Toca <b>Acomodar</b> para dibujar el salón: agrega las mesas con el nombre que les dicen (Loro, Ventana 1, Centro…) y las ventanas, postes y cuadros para ubicarse.</p>
      )}

      {vista === 'lista' && !editando ? (
        <div className="mesas">
          {visibles.map(m => {
            const e = estados[m.id]
            return (
              <button key={m.id} className={`mesa e-${e.estado}`} onClick={() => alTocar(m, e)}>
                <strong>{m.nombre}</strong>
                <small>{e.principal ? `con ${nombreDe(e.principal)}` : textoEstado(e)}</small>
              </button>
            )
          })}
        </div>
      ) : (visibles.length > 0 || editando) && (
        <div ref={plano} className={`plano ${editando ? 'editando' : ''}`} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
          onClick={ev => { if (editando && ev.target === plano.current) setElegida(null) }}>
          {elementos.map(e => {
            const t = ELEMENTOS[e.tipo] || ELEMENTOS.texto
            const estilo = { left: `${e.pos_x}%`, top: `${e.pos_y}%`, width: `${e.ancho}%`, height: `${e.alto}%` }
            const vertical = e.alto / ALTO_DE > e.ancho * 1.4
            return (
              <div key={e.clave} style={estilo} className={`elemento el-${e.tipo} ${vertical ? 'vertical' : ''} ${elegida === 'e' + e.clave ? 'elegida' : ''}`}
                onPointerDown={ev => abajo(ev, 'e' + e.clave, e)}>
                <span>{t.icono && <i>{t.icono}</i>}{e.etiqueta}</span>
              </div>
            )
          })}
          {visibles.map(m => {
            const e = estados[m.id]
            const estilo = { left: `${m.pos_x}%`, top: `${m.pos_y}%`, width: `${m.ancho}%`, height: `${m.alto}%`, '--letras': Math.max(5, ...m.nombre.split(/\s+/).map(w => w.length)) }
            return (
              <button key={m.id} style={estilo}
                className={`mesa-plano ${m.forma} e-${e.estado} ${e.principal ? 'unida' : ''} ${elegida === 'm' + m.id ? 'elegida' : ''}`}
                onPointerDown={ev => abajo(ev, 'm' + m.id, m)}
                onClick={() => { if (!editando) alTocar(m, e) }}>
                <strong>{m.nombre}</strong>
                {!editando && <small>{e.principal ? `+ ${nombreDe(e.principal)}` : textoEstado(e)}</small>}
              </button>
            )
          })}
          {editando && <span className="plano-pista">Arrastra con el dedo · toca algo para cambiarlo</span>}
        </div>
      )}

      {editando ? (
        <div className="plano-editor">
          {selMesa && (
            <div className="plano-herramientas">
              <div className="fila">
                <input className="campo crece" value={selMesa.nombre} maxLength={30} aria-label="Nombre de la mesa"
                  onChange={ev => cambiarMesa(selMesa.id, { nombre: ev.target.value })} />
                <button className="boton peligro" onClick={() => quitarMesa(selMesa)} aria-label="Quitar mesa"><Trash2 size={16} /></button>
              </div>
              <div className="chips">
                {FORMAS.map(([k, t]) => <button key={k} className={`chip mini ${selMesa.forma === k ? 'activo' : ''}`} onClick={() => forma(selMesa, k)}>{t}</button>)}
              </div>
              <div className="chips">
                {Object.keys(TAMANOS).map(t => <button key={t} className={`chip mini ${tamanoDe(selMesa) === t ? 'activo' : ''}`} onClick={() => tamano(selMesa, t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
              </div>
            </div>
          )}
          {selElem && (
            <div className="plano-herramientas">
              <div className="fila">
                <input className="campo crece" value={selElem.etiqueta || ''} maxLength={40} placeholder={ELEMENTOS[selElem.tipo]?.nombre}
                  aria-label="Nombre" onChange={ev => cambiarElemento(selElem.clave, { etiqueta: ev.target.value })} />
                <button className="boton peligro" aria-label="Quitar"
                  onClick={() => { setEditando(ed => ({ ...ed, elementos: ed.elementos.filter(x => x.clave !== selElem.clave) })); setElegida(null) }}><Trash2 size={16} /></button>
              </div>
              <div className="chips">
                <button className="chip mini" onClick={() => girar(selElem)}><RotateCw size={12} /> Girar</button>
                <button className="chip mini" onClick={() => escalar(selElem, 1.25)}><Maximize2 size={12} /> Más grande</button>
                <button className="chip mini" onClick={() => escalar(selElem, 0.8)}><Minimize2 size={12} /> Más pequeño</button>
              </div>
            </div>
          )}
          {!selMesa && !selElem && <p className="tenue pequeño">Toca una mesa o algo del salón para cambiarle el nombre, la forma o el tamaño.</p>}
          <div className="agregar-plano">
            <button className="boton primario" onClick={nuevaMesa}><Plus size={15} /> Mesa</button>
            <div className="chips desplazable sin-margen">
              {Object.entries(ELEMENTOS).map(([k, t]) => (
                <button key={k} className="chip mini" onClick={() => nuevoElemento(k)}>+ {t.icono} {t.nombre}</button>
              ))}
            </div>
          </div>
          <div className="fila">
            <button className="boton" onClick={cancelar}><X size={16} /> Cancelar</button>
            <button className="boton primario crece" disabled={guardando} onClick={guardar}><Check size={16} /> Guardar plano</button>
          </div>
        </div>
      ) : vista === 'plano' && (
        <div className="plano-pie">
          <small className="tenue">Toca una mesa para tomar el pedido o cobrar.</small>
          <button className="boton chico" onClick={empezar}><Move size={14} /> Acomodar</button>
        </div>
      )}
    </section>
  )
}
