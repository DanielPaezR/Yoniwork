// Listas de cosas por conseguir o por hacer (una por actividad), con lo que
// está por enviar ya aplicado para que se vea al instante sin señal.
import { hoy, sumarDias } from '../utils/formato'
import { diaBonito } from './agenda'

export const EMOJIS = ['🎉', '👑', '💍', '🎂', '🛒', '🎵', '🍽️', '🍾', '📦', '🧹', '🔧', '📝']

export const refLista = l => l.client_uuid || String(l.id)
export const refCosa = i => i.client_uuid || String(i.id)
const es = (x, ref) => (x.client_uuid && x.client_uuid === ref) || String(x.id) === ref

export function aplicarListas(listas, ops) {
  if (!listas) return listas
  let out = listas.map(l => ({ ...l, items: l.items.map(i => ({ ...i })) }))
  for (const p of ops) {
    if (p.error || !p.ruta?.startsWith('/listas')) continue
    const b = p.cuerpo || {}
    if (p.ruta === '/listas') {
      if (!out.some(l => l.client_uuid === b.client_uuid)) {
        out.push({
          id: null, client_uuid: b.client_uuid, titulo: b.titulo, emoji: b.emoji || null, fecha: b.fecha || null,
          compromiso_id: null, compromiso_ref: b.compromiso_ref || null, archivada: false, pendiente: true,
          items: (b.items || []).map((x, k) => (typeof x === 'object'
            ? { id: null, client_uuid: x.client_uuid, texto: x.texto, hecho: !!x.hecho, orden: k + 1, pendiente: true }
            : { id: null, client_uuid: null, texto: x, hecho: false, orden: k + 1, pendiente: true })),
        })
      }
      continue
    }
    let m = p.ruta.match(/^\/listas\/items\/([^/]+)(\/quitar)?$/)
    if (m) {
      for (const l of out) {
        const i = l.items.find(x => es(x, m[1]))
        if (!i) continue
        if (m[2]) l.items = l.items.filter(x => x !== i)
        else { if (b.texto !== undefined) i.texto = b.texto; if (b.hecho !== undefined) i.hecho = b.hecho; i.pendiente = true }
      }
      continue
    }
    m = p.ruta.match(/^\/listas\/([^/]+)(\/quitar|\/reiniciar|\/items|\/compartir|\/dejar-de-compartir|\/visto)?$/)
    if (!m) continue
    const l = out.find(x => es(x, m[1]))
    if (!l) continue
    if (m[2] === '/quitar') out = out.filter(x => x !== l)
    else if (m[2] === '/compartir') { if (!l.token || b.nuevo) l.token = b.token; if (b.permiso) l.permiso = b.permiso }
    else if (m[2] === '/dejar-de-compartir') l.token = null
    else if (m[2] === '/visto') l.items.forEach(i => { i.visto = true })
    else if (m[2] === '/reiniciar') l.items.forEach(i => { i.hecho = false })
    else if (m[2] === '/items') {
      if (!l.items.some(i => i.client_uuid === b.client_uuid)) {
        l.items.push({ id: null, client_uuid: b.client_uuid, texto: b.texto, hecho: false, orden: 1e9, pendiente: true })
      }
    } else {
      for (const k of ['titulo', 'emoji', 'fecha', 'archivada']) if (b[k] !== undefined) l[k] = b[k]
      if (b.compromiso_ref !== undefined) { l.compromiso_ref = b.compromiso_ref; l.compromiso_id = null; l.compromiso_uuid = null }
    }
  }
  return out
}

// ¿Esta lista es de este compromiso de la agenda?
export function esDe(l, c) {
  if (!c || c.auto) return false
  if (l.compromiso_ref) return l.compromiso_ref === String(c.id) || (c.client_uuid && l.compromiso_ref === c.client_uuid)
  return (l.compromiso_id && l.compromiso_id === c.id) || (l.compromiso_uuid && l.compromiso_uuid === c.client_uuid)
}

// Fecha de la actividad: la del compromiso enlazado o la de la lista.
export const fechaDe = l => l.compromiso_fecha || l.fecha || null

export function cuandoEs(l) {
  const f = fechaDe(l)
  if (!f) return null
  const h = hoy()
  if (f < h) return { texto: `Fue ${diaBonito(f).toLowerCase()}`, pasado: true }
  return { texto: diaBonito(f), pronto: f <= sumarDias(h, 1) }
}

export const avance = l => {
  const total = l.items.length, hechas = l.items.filter(i => i.hecho).length
  return { total, hechas, faltan: total - hechas, completa: total > 0 && hechas === total }
}

// Próximas primero, después las sin fecha y al final las que ya pasaron.
export function ordenarListas(a, b) {
  const h = hoy(), fa = fechaDe(a), fb = fechaDe(b)
  const grupo = f => (!f ? 1 : f >= h ? 0 : 2)
  return grupo(fa) - grupo(fb) || (grupo(fa) === 2 ? (fb || '').localeCompare(fa || '') : (fa || '').localeCompare(fb || '')) || (b.id || 0) - (a.id || 0)
}

// Enlace para compartir: el token lo genera el celular (sirve aunque no haya señal).
export function tokenNuevo() {
  const b = new Uint8Array(12); crypto.getRandomValues(b)
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('')
}
export const enlaceDe = l => `${location.origin}/l/${l.token}`
export const sinVer = l => l.items.filter(i => i.visto === false).length
