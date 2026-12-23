const ZONA = 'America/Bogota'

const fmtPesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })
export const pesos = n => fmtPesos.format(Math.round(Number(n) || 0))

// 1.250.000 → "$1,3 M"; 85.000 → "$85 mil"
export function pesosCorto(n) {
  const v = Math.abs(Number(n) || 0)
  const signo = n < 0 ? '−' : ''
  if (v >= 1e6) return `${signo}$${(v / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (v >= 1e3) return `${signo}$${Math.round(v / 1e3)} mil`
  return signo + pesos(v)
}

// Solo dígitos → número (para el teclado de montos)
export const aNumero = texto => Number(String(texto).replace(/\D/g, '')) || 0
export const conPuntos = n => (n ? Number(n).toLocaleString('es-CO') : '')

export function hoy() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date())
}

export function sumarDias(fechaISO, dias) {
  const d = new Date(fechaISO + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

export function fechaHora(valor) {
  const d = new Date(valor)
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(d)
  const hora = d.toLocaleTimeString('es-CO', { timeZone: ZONA, hour: 'numeric', minute: '2-digit' })
  if (dia === hoy()) return `Hoy, ${hora}`
  if (dia === sumarDias(hoy(), -1)) return `Ayer, ${hora}`
  return d.toLocaleDateString('es-CO', { timeZone: ZONA, day: 'numeric', month: 'short' }) + `, ${hora}`
}

// "martes 22" en la hora de Colombia; la madrugada cuenta para el día anterior.
export const diaDe = valor => new Date(new Date(valor).getTime() - 6 * 3600000)
  .toLocaleDateString('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric' }).replace(',', '')

export function hace(ms) {
  const min = Math.round((Date.now() - ms) / 60000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `hace ${h} h`
  return `hace ${Math.round(h / 24)} días`
}

// Cantidades con decimales (kg, litros): 2,5 · 24 · 0,75
export const cantidad = n => (n === null || n === undefined ? '' : Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 }))

// Texto con coma o punto decimal → número ('2,5' → 2.5). Vacío → null.
export function aDecimal(texto) {
  if (texto === null || texto === undefined || String(texto).trim() === '') return null
  const n = Number(String(texto).replace(/\s/g, '').replace(',', '.'))
  return isNaN(n) ? null : n
}

// '2026-12-09' o una fecha completa → '9 dic'
export function fechaCorta(valor) {
  if (!valor) return ''
  const d = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? new Date(valor + 'T12:00:00Z') : new Date(valor)
  return d.toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short' })
}

// '2026-12-18' → 'viernes 18 de dic.' (la fecha se toma tal cual, sin zona horaria)
export function fechaLarga(iso, { dia = true } = {}) {
  if (!iso) return ''
  return new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('es-CO', { ...(dia ? { weekday: 'long' } : {}), day: 'numeric', month: 'short', timeZone: 'UTC' })
}
