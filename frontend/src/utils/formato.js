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

export function hace(ms) {
  const min = Math.round((Date.now() - ms) / 60000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `hace ${h} h`
  return `hace ${Math.round(h / 24)} días`
}
