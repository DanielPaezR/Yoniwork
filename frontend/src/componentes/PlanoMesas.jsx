// Plano del salón visto desde arriba: cada mesa es un cuadro con el color de
// su estado, y alrededor lo que sirve para ubicarse (ventanas, postes,
// cuadros, barra, entrada…), porque en El Mirador las mesas se llaman por
// lo que tienen cerca: "Loro", "Ventana 2", "Poste 1".
//
// Todo el negocio es un solo plano ("General"). Cada celda es una mesa de
// 80×80; una mesa de verdad puede ser de 1, 2 o 3 de esas juntas (ancho ×
// fondo). En la discoteca, además, las celdas se pintan por zona (VIP,
// Pista, Barra…) y cada mesa queda en la zona donde está.
//
// Las mesas van en una cuadrícula de columnas (ancho) × filas (fondo) que se
// elige al acomodar (El Mirador: 3 × 4). No toda celda tiene mesa. Al
// acomodar se arrastran las mesas de celda en celda (si cae sobre otra, se
// cambian de puesto) o se toca una mesa y luego la celda vacía a donde va.
// Lo demás (ventanas, cuadros…) se mueve libre. Todo va en % del plano, así
// se ve igual en cualquier pantalla.
import { useMemo, useRef, useState } from 'react'
import { Move, Check, X, LayoutGrid, List, Plus, Trash2, RotateCw, Maximize2, Minimize2, Minus } from 'lucide-react'
import { pedir, uuid } from '../servicios/api'
import { totalDe } from '../servicios/caja'
import { pesosCorto } from '../utils/formato'

const FORMAS = [['cuadrada', 'Cuadrada'], ['redonda', 'Redonda']]
const FORMAS_DISCO = [['sofa', 'Sofá'], ['periquera', 'Periquera']]
const COLORES_ZONA = ['#f0b429', '#5aa9e6', '#a35cff', '#4caf7d', '#ef6f6c', '#ff9f43']

// Lo que no es mesa: tamaño inicial en % (ancho, alto) y cómo se ve.
export const ELEMENTOS = {
  ventana: { nombre: 'Ventana', icono: '🪟', ancho: 30, alto: 2.5 },
  poste: { nombre: 'Poste', icono: '', ancho: 5, alto: 3.75 },
  cuadro: { nombre: 'Cuadro', icono: '🖼️', ancho: 12, alto: 2.5 },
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
  comiendo: { nombre: 'Ya les entregaron', corto: '🍽' },
  limpiar: { nombre: 'Por limpiar', corto: '🧹 Limpiar' },
  libre: { nombre: 'Libre', corto: 'libre' },
}

// ---------- cuadrícula ----------
// Borde libre alrededor (para ventanas, paredes, barra) y espacio entre
// mesas. El plano tiene la proporción de la cuadrícula: cada celda es cuadrada.
const MARGEN = 6
const RELLENO = 0.09
export const CUADRICULA = { columnas: 3, filas: 4 }
const MAX_LADO = 12
const MAX_JUNTAS = 4
// Cuántas mesas de 80×80 van juntas: [de ancho, de fondo].
const spanDe = m => [m.celdas_ancho || 1, m.celdas_alto || 1]
// Planos viejos: "larga" / "alta" eran dos mesas juntas.
const normal = m => (m.forma === 'larga' ? { ...m, forma: 'cuadrada', celdas_ancho: Math.max(2, m.celdas_ancho || 1) }
  : m.forma === 'alta' ? { ...m, forma: 'cuadrada', celdas_alto: Math.max(2, m.celdas_alto || 1) }
  : { ...m, forma: m.forma || 'cuadrada' })
const celdaAncho = g => (100 - 2 * MARGEN) / g.columnas
const celdaAlto = g => (100 - 2 * MARGEN) / g.filas
const redondo = v => Math.round(v * 2) / 2

function rectCelda(c, r, span, g) {
  const [sc, sr] = span
  const w = celdaAncho(g), h = celdaAlto(g)
  return { pos_x: MARGEN + c * w + w * RELLENO, pos_y: MARGEN + r * h + h * RELLENO, ancho: w * sc - 2 * w * RELLENO, alto: h * sr - 2 * h * RELLENO }
}
const marcar = (ocup, m) => {
  const [sc, sr] = spanDe(m)
  for (let i = 0; i < sc; i++) for (let j = 0; j < sr; j++) ocup.set(`${m.celda_col + i},${m.celda_fila + j}`, m.id)
}
// Celdas ocupadas: "col,fila" → id de la mesa (sin contar las de "excepto").
function ocupacion(mesas, excepto = []) {
  const o = new Map()
  for (const m of mesas) if (!m.quitar && m.celda_col != null && !excepto.includes(m.id)) marcar(o, m)
  return o
}
function cabe(c, r, span, g, ocup) {
  const [sc, sr] = span
  if (c < 0 || r < 0 || c + sc > g.columnas || r + sr > g.filas) return false
  for (let i = 0; i < sc; i++) for (let j = 0; j < sr; j++) if (ocup.has(`${c + i},${r + j}`)) return false
  return true
}
// La celda libre más cerca de (cx, cy), en % del plano.
function libreCerca(span, g, ocup, cx = 50, cy = 50) {
  let mejor = null
  for (let r = 0; r < g.filas; r++) for (let c = 0; c < g.columnas; c++) {
    if (!cabe(c, r, span, g, ocup)) continue
    const d = (MARGEN + (c + 0.5) * celdaAncho(g) - cx) ** 2 + (MARGEN + (r + 0.5) * celdaAlto(g) - cy) ** 2
    if (!mejor || d < mejor.d) mejor = { c, r, d }
  }
  return mejor
}
// Cada mesa a una celda: las que ya tienen una que sirve se quedan; las demás
// van a la libre más cerca de donde estaban. Si no caben, se agregan filas.
function enCuadricula(mesas, g0) {
  let g = { ...g0 }
  for (;;) {
    const lista = mesas.map(normal)
    const ocup = new Map()
    const resto = []
    for (const m of lista) {
      if (m.quitar) continue
      if (m.celda_col != null && m.celda_fila != null && cabe(m.celda_col, m.celda_fila, spanDe(m), g, ocup)) marcar(ocup, m)
      else resto.push(m)
    }
    let falta = false
    for (const m of resto) {
      const cx = m.pos_x != null ? Number(m.pos_x) + (Number(m.ancho) || 15) / 2 : 50
      const cy = m.pos_y != null ? Number(m.pos_y) + (Number(m.alto) || 11) / 2 : 50
      let l = libreCerca(spanDe(m), g, ocup, cx, cy)
      if (!l && spanDe(m).join() !== '1,1') { m.celdas_ancho = 1; m.celdas_alto = 1; l = libreCerca([1, 1], g, ocup, cx, cy) }
      if (!l) { falta = true; break }
      m.celda_col = l.c; m.celda_fila = l.r
      marcar(ocup, m)
    }
    if (!falta || g.filas >= MAX_LADO) return { mesas: lista, g }
    g = { ...g, filas: g.filas + 1 }
  }
}
const conRect = (m, g) => (m.celda_col == null ? m : { ...m, ...rectCelda(m.celda_col, m.celda_fila, spanDe(m), g) })
// Zonas pintadas: "col,fila" → zona_id. Si nunca se han pintado, salen de
// las mesas que ya tienen zona.
function zonasIniciales(datos, mesasEnGrilla) {
  const z = new Map()
  if (datos.zona_celdas?.length) { for (const c of datos.zona_celdas) z.set(`${c.col},${c.fila}`, c.zona_id); return z }
  for (const m of mesasEnGrilla) {
    if (!m.zona_id || m.celda_col == null) continue
    const [sc, sr] = spanDe(m)
    for (let i = 0; i < sc; i++) for (let j = 0; j < sr; j++) z.set(`${m.celda_col + i},${m.celda_fila + j}`, m.zona_id)
  }
  return z
}

// Minutos a partir de los cuales la mesa se marca en rojo (la cocina usa 15 y 25).
export const TARDE = { listo: 5, llama: 5, cocinaAmarillo: 15, cocina: 25, atender: 10 }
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
  // El reloj de cada estado cuenta desde lo que importa en ese momento.
  const desde = (lista, campo, mas = 'viejo') => lista.reduce((a, i) => (i[campo] && (!a || (mas === 'viejo' ? i[campo] < a : i[campo] > a)) ? i[campo] : a), null)
  const listos = items.filter(i => i.estado === 'listo')
  if (listos.length) {
    // La comida está lista y nadie la ha llevado: cuenta desde que la cocina la sacó.
    const min = minutos(desde(listos, 'listo_en') || desde(listos, 'creado_en') || c.abierta_en)
    return { ...info, estado: 'listo', min, tarde: min >= TARDE.listo }
  }
  if (info.llamado || info.qr) {
    const min = minutos((ll[0] || c).creado_en || c.abierta_en)
    return { ...info, estado: 'llama', min, tarde: min >= TARDE.llama }
  }
  if (enCocina.length) {
    // Esperando la comida: desde el plato más viejo que sigue en la cocina.
    const min = minutos(desde(enCocina, 'creado_en') || c.abierta_en)
    return { ...info, estado: 'cocina', min, tarde: min >= TARDE.cocina, demora: min >= TARDE.cocinaAmarillo }
  }
  if (!items.length) {
    const min = minutos(c.abierta_en)
    return { ...info, estado: 'atender', min, tarde: min >= TARDE.atender }
  }
  // Ya les entregaron todo: desde la última entrega.
  const entregados = items.filter(i => i.estado === 'entregado')
  return { ...info, estado: 'comiendo', min: minutos(desde(entregados, 'entregado_en', 'nuevo') || desde(items, 'creado_en', 'nuevo') || c.abierta_en) }
}

function textoEstado(e) {
  if (e.estado === 'libre') return 'libre'
  if (e.estado === 'limpiar') return '🧹 limpiar'
  const t = tiempo(e.min ?? 0)
  if (e.estado === 'listo') return `🔔 llevar · ${t}`
  if (e.estado === 'llama') return `${e.llamado === 'cuenta' ? '🧾 cuenta' : e.qr && !e.llamado ? 'QR' : '🙋 llama'} · ${t}`
  if (e.estado === 'cocina') return `🍳${e.cocina} · ${t}`
  if (e.estado === 'atender') return `pedir · ${t}`
  return <>🍽 {t}<em> {pesosCorto(e.total)}</em></>
}

// Alguien del personal está anotando el pedido de esta mesa ahora mismo
// (va aparte para no tapar el reloj).
const quienAnota = e => (e.c?.atienden || []).find(p => p.anotando)?.nombre.split(' ')[0]

const clasesEstado = e => `e-${e.estado}${e.tarde ? ' tarde' : e.demora ? ' demora' : ''}`

// Para el tamaño del nombre: la palabra más larga manda, y las largas
// (Ventilador, Ventana) se achican un poco más para que no se partan.
function letrasDe(nombre) {
  const larga = Math.max(...String(nombre || '').split(/\s+/).map(w => w.length))
  return larga > 6 ? larga * 1.2 : Math.max(5, larga)
}

export default function PlanoMesas({ negocioId, mesas, cuentas, llamados, alTocar, alGuardar, esDisco = false, puedeAcomodar = true }) {
  const [vista, setVista] = useState(() => { try { return localStorage.getItem('caja_vista') || 'plano' } catch { return 'plano' } })
  const [editando, setEditando] = useState(null) // { mesas, elementos, g, zonas, modo, pincel, zonasNuevas } mientras se acomoda
  const [elegida, setElegida] = useState(null) // 'm<id>' o 'e<clave>'
  const [flotante, setFlotante] = useState(null) // mesa que se está arrastrando: { id, x, y }
  const [guardando, setGuardando] = useState(false)
  const plano = useRef(null)
  const arrastre = useRef(null)

  // Un solo plano para todo el negocio.
  const enVista = useMemo(() => {
    if (!mesas) return null
    const r = enCuadricula(mesas.mesas, { columnas: mesas.cuadricula?.columnas || CUADRICULA.columnas, filas: mesas.cuadricula?.filas || CUADRICULA.filas })
    return { ...r, zonas: esDisco ? zonasIniciales(mesas, r.mesas) : new Map() }
  }, [mesas, esDisco])
  if (!mesas || !enVista) return null

  const g = editando?.g || enVista.g
  const asp = g.columnas / g.filas // ancho/alto del plano: un cuadrado de A% de ancho mide A·asp % de alto
  const elementosTodos = (mesas.elementos || []).map(e => ({ ...e, clave: String(e.id) }))
  const lista = (editando?.mesas || enVista.mesas).map(m => conRect(m, g))
  const elementos = editando?.elementos || elementosTodos
  const zonasDef = [...mesas.zonas, ...(editando?.zonasNuevas || [])]
  const pintadas = editando?.zonas || enVista.zonas
  const zonaDe = id => zonasDef.find(z => z.id === id)
  const modoZonas = editando?.modo === 'zonas'
  const estados = Object.fromEntries(lista.map(m => [m.id, editando ? { estado: 'libre' } : estadoMesa(m, cuentas, llamados)]))
  const nombreDe = id => mesas.mesas.find(x => x.id === id)?.nombre
  const cambiarVista = v => { setVista(v); try { localStorage.setItem('caja_vista', v) } catch {} }

  // Cuántas mesas hay en cada estado (para la leyenda).
  const cuenta = {}
  for (const m of lista) if (!m.quitar) cuenta[estados[m.id].estado] = (cuenta[estados[m.id].estado] || 0) + 1

  // ---- acomodar ----
  function empezar() {
    setEditando({ mesas: enVista.mesas, elementos: elementosTodos, g: enVista.g, zonas: new Map(enVista.zonas), modo: 'mesas', pincel: mesas.zonas[0]?.id || null, zonasNuevas: [] })
    setElegida(null)
    setTimeout(() => plano.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  function cancelar() { setEditando(null); setElegida(null); setFlotante(null) }
  const cambiarMesa = (id, cambio) => setEditando(ed => ({ ...ed, mesas: ed.mesas.map(m => (m.id === id ? { ...m, ...cambio } : m)) }))
  const cambiarElemento = (clave, cambio) => setEditando(ed => ({ ...ed, elementos: ed.elementos.map(e => (e.clave === clave ? { ...e, ...cambio } : e)) }))
  const pctDe = ev => {
    const r = plano.current.getBoundingClientRect()
    return { x: (ev.clientX - r.left) / r.width * 100, y: (ev.clientY - r.top) / r.height * 100 }
  }
  // Celda en la que cae una mesa cuya esquina está en (x, y).
  const celdaEn = (x, y, span) => {
    const [sc, sr] = span
    const c = Math.round((x - MARGEN) / celdaAncho(g) - RELLENO)
    const r = Math.round((y - MARGEN) / celdaAlto(g) - RELLENO)
    return { c: Math.min(Math.max(0, c), g.columnas - sc), r: Math.min(Math.max(0, r), g.filas - sr) }
  }

  // Lleva la mesa a la celda (c, r). Si ahí hay otra mesa y caben cambiadas, se cambian de puesto.
  function llevar(m, c, r) {
    const resto = ocupacion(editando.mesas, [m.id])
    if (cabe(c, r, spanDe(m), g, resto)) return cambiarMesa(m.id, { celda_col: c, celda_fila: r })
    const otra = editando.mesas.find(x => x.id === resto.get(`${c},${r}`))
    if (!otra || otra.celda_col !== c || otra.celda_fila !== r) return
    const sinAmbas = ocupacion(editando.mesas, [m.id, otra.id])
    if (!cabe(c, r, spanDe(m), g, sinAmbas)) return
    marcar(sinAmbas, { ...m, celda_col: c, celda_fila: r })
    if (!cabe(m.celda_col, m.celda_fila, spanDe(otra), g, sinAmbas)) return
    setEditando(ed => ({
      ...ed, mesas: ed.mesas.map(x => (x.id === m.id ? { ...x, celda_col: c, celda_fila: r }
        : x.id === otra.id ? { ...x, celda_col: m.celda_col, celda_fila: m.celda_fila } : x)),
    }))
  }

  function abajo(ev, clave, obj) {
    if (!editando) return
    ev.preventDefault()
    ev.stopPropagation()
    const p = pctDe(ev)
    arrastre.current = { clave, dx: p.x - obj.pos_x, dy: p.y - obj.pos_y, x0: p.x, y0: p.y, movido: false }
    ev.currentTarget.setPointerCapture?.(ev.pointerId)
    if (clave[0] === 'e') setElegida(clave)
  }
  function mover(ev) {
    const a = arrastre.current
    if (!a) return
    const p = pctDe(ev)
    if (!a.movido && Math.hypot(p.x - a.x0, (p.y - a.y0) / asp) < 2) return
    a.movido = true
    if (a.clave[0] === 'm') {
      const m = lista.find(x => 'm' + x.id === a.clave)
      if (m) setFlotante({ id: m.id, x: Math.min(100 - m.ancho, Math.max(0, p.x - a.dx)), y: Math.min(100 - m.alto, Math.max(0, p.y - a.dy)) })
      return
    }
    const e = editando.elementos.find(x => 'e' + x.clave === a.clave)
    if (!e) return
    cambiarElemento(e.clave, {
      pos_x: redondo(Math.min(100 - e.ancho, Math.max(0, p.x - a.dx))),
      pos_y: redondo(Math.min(100 - e.alto, Math.max(0, p.y - a.dy))),
    })
  }
  function soltar() {
    const a = arrastre.current
    arrastre.current = null
    if (!a || a.clave[0] !== 'm') return
    const m = editando.mesas.find(x => 'm' + x.id === a.clave)
    if (!m) return
    if (!a.movido) { setElegida(elegida === a.clave ? null : a.clave); return }
    if (flotante) {
      const { c, r } = celdaEn(flotante.x, flotante.y, spanDe(m))
      llevar(m, c, r)
    }
    setFlotante(null)
    setElegida(a.clave)
  }
  // Toque en una celda vacía: la mesa elegida se pasa ahí, o se crea una.
  function tocarCelda(c, r) {
    const sel = elegida?.[0] === 'm' && editando.mesas.find(m => 'm' + m.id === elegida)
    if (sel) llevar(sel, c, r)
    else nuevaMesa(c, r)
  }

  function cambiarCuadricula(cambio) {
    const nueva = { ...editando.g, ...cambio }
    if (nueva.columnas < 1 || nueva.filas < 1 || nueva.columnas > MAX_LADO || nueva.filas > MAX_LADO) return
    const r = enCuadricula(editando.mesas, nueva)
    if (r.g.filas !== nueva.filas) return alert('No caben todas las mesas en una cuadrícula más pequeña. Quita alguna primero.')
    const zonas = new Map([...editando.zonas].filter(([k]) => { const [c, f] = k.split(',').map(Number); return c < nueva.columnas && f < nueva.filas }))
    setEditando(ed => ({ ...ed, mesas: r.mesas, g: nueva, zonas }))
  }
  // Cuántas mesas de 80×80 se juntan para armar esta (de ancho × de fondo).
  function juntar(m, sc, sr) {
    if (sc < 1 || sr < 1 || sc > MAX_JUNTAS || sr > MAX_JUNTAS) return
    const span = [sc, sr]
    const ocup = ocupacion(editando.mesas, [m.id])
    if (cabe(m.celda_col, m.celda_fila, span, g, ocup)) return cambiarMesa(m.id, { celdas_ancho: sc, celdas_alto: sr })
    const l = libreCerca(span, g, ocup, m.pos_x + m.ancho / 2, m.pos_y + m.alto / 2)
    if (!l) return alert('No hay espacio libre para una mesa de ese tamaño. Agranda la cuadrícula o mueve otras mesas.')
    cambiarMesa(m.id, { celdas_ancho: sc, celdas_alto: sr, celda_col: l.c, celda_fila: l.r })
  }
  // Zonas (discoteca): tocar una celda la pinta con la zona elegida.
  function pintar(c, r) {
    setEditando(ed => {
      const zonas = new Map(ed.zonas)
      if (ed.pincel) zonas.set(`${c},${r}`, ed.pincel); else zonas.delete(`${c},${r}`)
      return { ...ed, zonas }
    })
  }
  async function nuevaZona() {
    const nombre = prompt('¿Cómo se llama la zona? (ej: VIP, Pista, Barra, Terraza)')
    if (!nombre?.trim()) return
    const minimo = prompt('¿Consumo mínimo por mesa en esa zona? (0 si no tiene)', '0')
    const usados = zonasDef.map(z => z.color)
    const color = COLORES_ZONA.find(c => !usados.includes(c)) || COLORES_ZONA[zonasDef.length % COLORES_ZONA.length]
    try {
      const z = await pedir('POST', '/zonas', { negocio_id: negocioId, nombre: nombre.trim(), consumo_minimo: Number(String(minimo || '0').replace(/\D/g, '')) || 0, color })
      setEditando(ed => ({ ...ed, zonasNuevas: [...ed.zonasNuevas, z], pincel: z.id }))
    } catch (e) {
      alert(e.message === 'Sin conexión' ? 'Necesitas señal para crear la zona.' : e.message)
    }
  }
  function nuevaMesa(c, r) {
    let celda = c != null ? { c, r } : libreCerca([1, 1], g, ocupacion(editando.mesas))
    let gNueva = g
    if (!celda) {
      if (g.filas >= MAX_LADO) return alert('No hay celdas libres.')
      gNueva = { ...g, filas: g.filas + 1 }
      celda = { c: 0, r: g.filas }
    }
    const nombre = prompt('¿Cómo le dicen a esta mesa? (ej: Loro, Ventana 2, Centro)')
    if (!nombre?.trim()) return
    const id = 'n' + uuid()
    setEditando(ed => ({ ...ed, g: gNueva, mesas: [...ed.mesas, { id, nuevo: true, nombre: nombre.trim().slice(0, 30), forma: 'cuadrada', celdas_ancho: 1, celdas_alto: 1, celda_col: celda.c, celda_fila: celda.r }] }))
    setElegida('m' + id)
  }
  function nuevoElemento(tipo) {
    const t = ELEMENTOS[tipo]
    const clave = 'n' + uuid()
    const etiqueta = tipo === 'texto' ? prompt('¿Qué dice el letrero?') : t.nombre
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
    const ancho = Math.min(100, e.alto / asp), alto = Math.min(100, e.ancho * asp)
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
        general: true,
        columnas: editando.g.columnas,
        filas: editando.g.filas,
        // La zona de cada mesa es la de la celda donde empieza.
        mesas: editando.mesas.map(m => conRect(m, editando.g)).map(m => ({
          id: m.nuevo ? undefined : m.id, nuevo: !!m.nuevo, quitar: !!m.quitar, nombre: m.nombre,
          pos_x: m.pos_x, pos_y: m.pos_y, ancho: m.ancho, alto: m.alto, forma: m.forma,
          celda_col: m.celda_col, celda_fila: m.celda_fila, celdas_ancho: spanDe(m)[0], celdas_alto: spanDe(m)[1],
          zona_id: esDisco ? editando.zonas.get(`${m.celda_col},${m.celda_fila}`) || null : null,
        })),
        ...(esDisco ? { zona_celdas: [...editando.zonas].map(([k, zona_id]) => { const [col, fila] = k.split(',').map(Number); return { col, fila, zona_id } }) } : {}),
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

  const selMesa = editando && elegida?.[0] === 'm' ? lista.find(m => 'm' + m.id === elegida) : null
  const selElem = editando && elegida?.[0] === 'e' ? editando.elementos.find(e => 'e' + e.clave === elegida) : null
  const visibles = lista.filter(m => !m.quitar)
  const ocupadas = editando ? ocupacion(editando.mesas) : null
  const flot = flotante && lista.find(x => x.id === flotante.id)
  const destino = flot ? { ...celdaEn(flotante.x, flotante.y, spanDe(flot)), span: spanDe(flot) } : null
  const enDestino = (c, r) => destino && c >= destino.c && c < destino.c + destino.span[0] && r >= destino.r && r < destino.r + destino.span[1]
  // Zonas que se ven en el plano (con su celda de arriba a la izquierda para el letrero).
  const zonasVistas = []
  for (const [k, id] of pintadas) {
    const [c, r] = k.split(',').map(Number)
    if (c >= g.columnas || r >= g.filas || !zonaDe(id)) continue
    const z = zonasVistas.find(x => x.id === id)
    if (!z) zonasVistas.push({ id, c, r })
    else if (r < z.r || (r === z.r && c < z.c)) Object.assign(z, { c, r })
  }
  // Celda de zona: el cuadro completo de la celda (sin el espacio entre mesas).
  const rectZona = (c, r) => ({ left: `${MARGEN + c * celdaAncho(g)}%`, top: `${MARGEN + r * celdaAlto(g)}%`, width: `${celdaAncho(g)}%`, height: `${celdaAlto(g)}%` })

  return (
    <section className="tarjeta plano-tarjeta">
      <div className="fila-titulo">
        <h3>General</h3>
        {!editando && (
          <div className="segmentos mini">
            <button className={`segmento ${vista === 'plano' ? 'activo' : ''}`} onClick={() => cambiarVista('plano')} aria-label="Ver plano"><LayoutGrid size={15} /></button>
            <button className={`segmento ${vista === 'lista' ? 'activo' : ''}`} onClick={() => cambiarVista('lista')} aria-label="Ver lista"><List size={15} /></button>
          </div>
        )}
      </div>
      {esDisco && !editando && zonasVistas.length > 0 && (
        <div className="zonas-leyenda">
          {zonasVistas.map(({ id }) => { const z = zonaDe(id); return (
            <span key={id}><i style={{ background: z.color }} />{z.nombre}{z.consumo_minimo > 0 && <em> · mín {pesosCorto(z.consumo_minimo)}</em>}</span>
          ) })}
        </div>
      )}

      {!editando && visibles.length > 0 && (
        <div className="estados-resumen">
          {Object.keys(ESTADOS).filter(k => cuenta[k]).map(k => (
            <span key={k} className={`estado-chip e-${k}`}><i />{cuenta[k]} {ESTADOS[k].nombre.toLowerCase()}</span>
          ))}
        </div>
      )}

      {!editando && !visibles.length && (
        <p className="tenue">Aún no hay mesas. Toca <b>Acomodar</b> para dibujar el salón: elige de cuántas mesas es la cuadrícula, toca cada celda para poner una mesa con el nombre que le dicen (Loro, Ventana 1, Centro…) y agrega las ventanas, postes y cuadros para ubicarse.</p>
      )}

      {editando && esDisco && (
        <div className="segmentos dos">
          <button className={`segmento ${!modoZonas ? 'activo' : ''}`} onClick={() => { setEditando(ed => ({ ...ed, modo: 'mesas' })); setElegida(null) }}>Mesas</button>
          <button className={`segmento ${modoZonas ? 'activo' : ''}`} onClick={() => { setEditando(ed => ({ ...ed, modo: 'zonas' })); setElegida(null) }}>Zonas</button>
        </div>
      )}
      {modoZonas && (
        <div className="chips desplazable">
          {zonasDef.map(z => (
            <button key={z.id} className={`chip mini zona-pincel ${editando.pincel === z.id ? 'activo' : ''}`} onClick={() => setEditando(ed => ({ ...ed, pincel: z.id }))}>
              <i style={{ background: z.color }} />{z.nombre}
            </button>
          ))}
          <button className={`chip mini ${editando.pincel == null ? 'activo' : ''}`} onClick={() => setEditando(ed => ({ ...ed, pincel: null }))}>Sin zona</button>
          <button className="chip mini" onClick={nuevaZona}><Plus size={12} /> Zona</button>
        </div>
      )}
      {editando && !modoZonas && (
        <div className="cuadricula-control">
          <span>Cuadrícula</span>
          <div className="contador">
            <button className="icono" aria-label="Menos columnas" onClick={() => cambiarCuadricula({ columnas: g.columnas - 1 })}><Minus size={16} /></button>
            <b>{g.columnas}</b>
            <button className="icono" aria-label="Más columnas" onClick={() => cambiarCuadricula({ columnas: g.columnas + 1 })}><Plus size={16} /></button>
          </div>
          <small>de ancho ×</small>
          <div className="contador">
            <button className="icono" aria-label="Menos filas" onClick={() => cambiarCuadricula({ filas: g.filas - 1 })}><Minus size={16} /></button>
            <b>{g.filas}</b>
            <button className="icono" aria-label="Más filas" onClick={() => cambiarCuadricula({ filas: g.filas + 1 })}><Plus size={16} /></button>
          </div>
          <small>de fondo</small>
        </div>
      )}

      {vista === 'lista' && !editando ? (
        <div className="mesas">
          {visibles.map(m => {
            const e = estados[m.id]
            return (
              <button key={m.id} className={`mesa ${clasesEstado(e)}`} onClick={() => alTocar(m, e)}>
                {quienAnota(e) && <span className="mesa-anota">✍️ {quienAnota(e)}</span>}
                <strong>{m.nombre}</strong>
                <small>{e.principal ? `con ${nombreDe(e.principal)}` : textoEstado(e)}</small>
              </button>
            )
          })}
        </div>
      ) : (visibles.length > 0 || editando) && (
        <div ref={plano} className={`plano ${editando ? 'editando' : ''} ${esDisco ? 'tema-disco' : 'tema-restaurante'}`} style={{ aspectRatio: `${g.columnas} / ${g.filas}` }}
          onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
          onClick={ev => { if (editando && ev.target === plano.current) setElegida(null) }}>
          {[...pintadas].map(([k, id]) => {
            const [c, r] = k.split(',').map(Number)
            const z = zonaDe(id)
            if (!z || c >= g.columnas || r >= g.filas) return null
            return <div key={'z' + k} className="zona-celda" style={{ ...rectZona(c, r), '--zona': z.color }} />
          })}
          {zonasVistas.map(({ id, c, r }) => (
            <span key={'zl' + id} className="zona-letrero" style={{ left: `${MARGEN + c * celdaAncho(g)}%`, top: `${MARGEN + r * celdaAlto(g)}%`, '--zona': zonaDe(id).color }}>{zonaDe(id).nombre}</span>
          ))}
          {modoZonas && Array.from({ length: g.filas }, (_, r) => Array.from({ length: g.columnas }, (_, c) => (
            <button key={'p' + c + ',' + r} className="pintar-celda" style={rectZona(c, r)} aria-label={`Pintar celda ${c + 1},${r + 1}`} onClick={() => pintar(c, r)} />
          )))}
          {editando && !modoZonas && Array.from({ length: g.filas }, (_, r) => Array.from({ length: g.columnas }, (_, c) => {
            const libre = !ocupadas.has(`${c},${r}`)
            const rc = rectCelda(c, r, [1, 1], g)
            return (
              <button key={`${c},${r}`} className={`celda ${libre ? 'libre' : ''} ${enDestino(c, r) ? 'destino' : ''}`}
                style={{ left: `${rc.pos_x}%`, top: `${rc.pos_y}%`, width: `${rc.ancho}%`, height: `${rc.alto}%` }}
                onClick={() => libre && tocarCelda(c, r)} aria-label={libre ? (selMesa ? `Pasar ${selMesa.nombre} aquí` : 'Poner una mesa aquí') : undefined}>
                {libre && <Plus size={16} />}
              </button>
            )
          }))}
          {elementos.map(e => {
            const t = ELEMENTOS[e.tipo] || ELEMENTOS.texto
            const estilo = { left: `${e.pos_x}%`, top: `${e.pos_y}%`, width: `${e.ancho}%`, height: `${e.alto}%` }
            const vertical = e.alto / asp > e.ancho * 1.4
            return (
              <div key={e.clave} style={estilo} className={`elemento el-${e.tipo} ${vertical ? 'vertical' : ''} ${elegida === 'e' + e.clave ? 'elegida' : ''}`}
                data-nombre={(e.etiqueta || '').toLowerCase()}
                onPointerDown={ev => abajo(ev, 'e' + e.clave, e)}>
                <span>{t.icono && <i>{t.icono}</i>}{e.etiqueta}</span>
              </div>
            )
          })}
          {visibles.map(m => {
            const e = estados[m.id]
            const f = flotante?.id === m.id ? flotante : null
            const [sc, sr] = spanDe(m)
            const estilo = { left: `${f ? f.x : m.pos_x}%`, top: `${f ? f.y : m.pos_y}%`, width: `${m.ancho}%`, height: `${m.alto}%`, '--letras': letrasDe(m.nombre), '--sc': sc, '--sr': sr }
            return (
              <button key={m.id} style={estilo}
                className={`mesa-plano ${m.forma} ${sc * sr > 1 ? 'juntas' : ''} ${clasesEstado(e)} ${e.principal ? 'unida' : ''} ${elegida === 'm' + m.id ? 'elegida' : ''} ${f ? 'flotando' : ''}`}
                onPointerDown={ev => abajo(ev, 'm' + m.id, m)}
                onClick={() => { if (!editando) alTocar(m, e) }}>
                {!editando && !e.principal && quienAnota(e) && <span className="mesa-anota">✍️ {quienAnota(e)}</span>}
                <strong>{m.nombre}</strong>
                {!editando && <small>{e.principal ? `+ ${nombreDe(e.principal)}` : textoEstado(e)}</small>}
              </button>
            )
          })}
        </div>
      )}

      {editando ? (
        <div className="plano-editor">
          {modoZonas ? (
            <p className="tenue pequeño">Elige una zona y toca las celdas que le tocan, como pintando. Cada mesa queda en la zona de la celda donde empieza.</p>
          ) : <>
          <p className="tenue pequeño">
            {selMesa ? <>Arrastra <b>{selMesa.nombre}</b> o toca una celda vacía para pasarla ahí. Si la sueltas sobre otra mesa, se cambian de puesto.</>
              : 'Arrastra las mesas de celda en celda. Toca una celda vacía (+) para poner una mesa nueva.'}
          </p>
          {selMesa && (
            <div className="plano-herramientas">
              <div className="fila">
                <input className="campo crece" value={selMesa.nombre} maxLength={30} aria-label="Nombre de la mesa"
                  onChange={ev => cambiarMesa(selMesa.id, { nombre: ev.target.value })} />
                <button className="boton peligro" onClick={() => quitarMesa(selMesa)} aria-label="Quitar mesa"><Trash2 size={16} /></button>
              </div>
              <div className="juntas-control">
                <span>Mesas de 80×80 juntas</span>
                <div className="contador">
                  <button className="icono" aria-label="Menos de ancho" onClick={() => juntar(selMesa, spanDe(selMesa)[0] - 1, spanDe(selMesa)[1])}><Minus size={16} /></button>
                  <b>{spanDe(selMesa)[0]}</b>
                  <button className="icono" aria-label="Más de ancho" onClick={() => juntar(selMesa, spanDe(selMesa)[0] + 1, spanDe(selMesa)[1])}><Plus size={16} /></button>
                </div>
                <small>de ancho ×</small>
                <div className="contador">
                  <button className="icono" aria-label="Menos de fondo" onClick={() => juntar(selMesa, spanDe(selMesa)[0], spanDe(selMesa)[1] - 1)}><Minus size={16} /></button>
                  <b>{spanDe(selMesa)[1]}</b>
                  <button className="icono" aria-label="Más de fondo" onClick={() => juntar(selMesa, spanDe(selMesa)[0], spanDe(selMesa)[1] + 1)}><Plus size={16} /></button>
                </div>
                <small>de fondo = <b>{spanDe(selMesa)[0] * spanDe(selMesa)[1]}</b> {spanDe(selMesa)[0] * spanDe(selMesa)[1] === 1 ? 'mesa' : 'mesas'}</small>
              </div>
              <div className="chips">
                {(esDisco ? [...FORMAS, ...FORMAS_DISCO] : FORMAS).map(([k, t]) => (
                  <button key={k} className={`chip mini ${selMesa.forma === k ? 'activo' : ''}`} onClick={() => cambiarMesa(selMesa.id, { forma: k })}>{t}</button>
                ))}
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
          <div className="agregar-plano">
            <button className="boton primario" onClick={() => nuevaMesa()}><Plus size={15} /> Mesa</button>
            <div className="chips desplazable sin-margen">
              {Object.entries(ELEMENTOS).map(([k, t]) => (
                <button key={k} className="chip mini" onClick={() => nuevoElemento(k)}>+ {t.icono} {t.nombre}</button>
              ))}
            </div>
          </div>
          </>}
          <div className="fila">
            <button className="boton" onClick={cancelar}><X size={16} /> Cancelar</button>
            <button className="boton primario crece" disabled={guardando} onClick={guardar}><Check size={16} /> Guardar plano</button>
          </div>
        </div>
      ) : vista === 'plano' && (
        <div className="plano-pie">
          <small className="tenue">Toca una mesa para tomar el pedido o cobrar.</small>
          {puedeAcomodar && <button className="boton chico" onClick={empezar}><Move size={14} /> Acomodar</button>}
        </div>
      )}
    </section>
  )
}
