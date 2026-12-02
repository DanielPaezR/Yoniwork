// Agenda de Yoni: tipos de compromiso, cambios pendientes aplicados al
// instante (para mover sin señal) y textos de "cuándo es".
import { hoy, sumarDias } from '../utils/formato'
import { horaCorta, diaSemana, DIAS_LARGOS, nombreMes, diaDelMes } from './personal'

export const TIPOS = {
  reunion: { nombre: 'Reunión', emoji: '🤝', color: '#4f9fe0' },
  evento: { nombre: 'Evento', emoji: '🎉', color: '#a879e6' },
  pago: { nombre: 'Pago', emoji: '💸', color: '#e8952f' },
  pendiente: { nombre: 'Pendiente', emoji: '✅', color: '#34a874' },
  otro: { nombre: 'Otro', emoji: '📌', color: '#7d90a6' },
}
export const ORDEN_TIPOS = ['reunion', 'evento', 'pago', 'pendiente', 'otro']
export const tipoDe = t => TIPOS[t] || TIPOS.otro

export const RECORDAR = [
  { min: null, texto: 'No' },
  { min: 15, texto: '15 min antes' },
  { min: 60, texto: '1 hora antes' },
  { min: 1440, texto: '1 día antes' },
]

export const refDe = c => c.client_uuid || String(c.id)
const coincide = (c, ref) => (c.client_uuid && c.client_uuid === ref) || String(c.id) === ref
const CAMPOS = ['tipo', 'titulo', 'fecha', 'hora_inicio', 'hora_fin', 'lugar', 'notas', 'monto', 'negocio_id', 'recordar_min', 'hecho']

// Aplica lo que está por enviar (cola sin señal o en vuelo) sobre la lista.
export function aplicarAgenda(lista, ops) {
  if (!lista) return lista
  let out = lista.map(c => ({ ...c }))
  for (const p of ops) {
    if (p.error || !p.ruta?.startsWith('/agenda')) continue
    const b = p.cuerpo || {}
    if (p.ruta === '/agenda' && p.metodo !== 'PATCH') {
      if (!out.some(c => c.client_uuid === b.client_uuid)) {
        const nuevo = { id: null, client_uuid: b.client_uuid, hecho: false, pendiente: true, serie_uuid: null }
        for (const k of CAMPOS) if (b[k] !== undefined) nuevo[k] = b[k]
        out.push(nuevo)
      }
      continue
    }
    const m = p.ruta.match(/^\/agenda\/([^/]+)(\/quitar)?$/)
    if (!m) continue
    const ref = decodeURIComponent(m[1])
    const c = out.find(x => coincide(x, ref))
    if (!c) continue
    if (m[2]) {
      out = out.filter(x => x !== c && !(b.siguientes && c.serie_uuid && x.serie_uuid === c.serie_uuid && x.fecha >= c.fecha))
    } else {
      for (const k of CAMPOS) if (b[k] !== undefined) c[k] = b[k]
      if (b.hora_inicio === null) c.hora_fin = null
      c.pendiente = true
    }
  }
  return out
}

export const minutos = h => { if (!h) return null; const [a, b] = h.split(':').map(Number); return a * 60 + b }
export const ahoraMin = () => {
  const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit' }).split(':').map(Number)
  return h * 60 + m
}

// Primero lo de todo el día, después por hora.
export const ordenar = (a, b) => (minutos(a.hora_inicio) ?? -1) - (minutos(b.hora_inicio) ?? -1) || (a.titulo || '').localeCompare(b.titulo || '')

export function horario(c) {
  if (!c.hora_inicio) return 'Todo el día'
  return c.hora_fin ? `${horaCorta(c.hora_inicio)} – ${horaCorta(c.hora_fin)}` : horaCorta(c.hora_inicio)
}

// "Hoy", "Mañana", "Jueves 10", "10 de diciembre"
export function diaBonito(f) {
  const h = hoy()
  if (f === h) return 'Hoy'
  if (f === sumarDias(h, 1)) return 'Mañana'
  if (f === sumarDias(h, -1)) return 'Ayer'
  if (f > h && f <= sumarDias(h, 6)) return `${DIAS_LARGOS[diaSemana(f) - 1]} ${diaDelMes(f)}`
  return `${diaDelMes(f)} de ${nombreMes(f)}`
}

// "en 40 min", "en 2 h", "ahora" (solo para hoy con hora)
export function faltaPara(c) {
  if (c.fecha !== hoy() || !c.hora_inicio) return null
  const d = minutos(c.hora_inicio) - ahoraMin()
  if (d < -5) return null
  if (d <= 5) return 'ahora'
  if (d < 60) return `en ${d} min`
  const h = Math.floor(d / 60), r = d % 60
  return `en ${h} h${r >= 10 ? ` ${r} min` : ''}`
}

// Otros compromisos del mismo día cuyas horas se cruzan con estas.
export function cruces(f, lista) {
  if (!f.hora_inicio) return []
  const a = minutos(f.hora_inicio), b = minutos(f.hora_fin) ?? a + 60
  return lista.filter(c => c.fecha === f.fecha && c.hora_inicio && !c.hecho && refDe(c) !== f.ref && (() => {
    const x = minutos(c.hora_inicio), y = minutos(c.hora_fin) ?? x + 60
    return x < b && a < y
  })())
}
