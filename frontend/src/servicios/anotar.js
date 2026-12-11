// "Anotar rápido": Yoni escribe o dicta (con el micrófono del teclado) lo que
// tiene en la cabeza y aquí se reconoce, sin internet ni IA, el día, la hora,
// la plata y si es reunión, pago, evento o pendiente.
import { hoy, sumarDias } from '../utils/formato'
import { diaSemana, MESES } from './personal'

const DIAS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
// Quita tildes sin cambiar el largo del texto (para poder recortar el original).
const plano = s => s.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/ñ/g, 'n')

// Separa lo dictado en notas: por renglón, punto o punto y coma.
export function separar(texto) {
  return texto.split(/\n|;|\.(?=\s|$)/).map(s => s.replace(/^\s*(?:[-–•*]|\d+[).-])\s*/, '').trim()).filter(s => s.length > 1)
}

// Para listas: además separa por comas ("globos, 20 sillas, hielo").
export function separarCosas(texto) {
  return separar(texto).flatMap(s => s.split(/,| y (?=\d)/)).map(s => s.trim()).filter(Boolean)
    .map(s => s.charAt(0).toUpperCase() + s.slice(1))
}

const TIPO = [
  ['pago', /\b(pagar|pago|pagarle|consignar|consignarle|consignacion|transferir|transferirle|abonar|abono|cuota|arriendo|factura|deuda|cobrar|cobro)\b/],
  ['reunion', /\b(reunion|reunirme|reunirnos|junta|cita|almuerzo con|almorzar con|cafe con|verme con|vernos con|visita de|visitar a|entrevista)\b/],
  ['evento', /\b(evento|fiesta|quince|quinces|boda|matrimonio|cumpleanos|bautizo|primera comunion|grado|concierto|show|inauguracion|despedida)\b/],
]

function proximoDia(h, idx, este) {
  const hoyIdx = diaSemana(h) - 1
  let d = (idx - hoyIdx + 7) % 7
  if (d === 0 && !este) d = 7
  return sumarDias(h, d)
}

function fechaDiaMes(h, dia, mes) {
  if (dia < 1 || dia > 31 || mes < 0 || mes > 11) return null
  let anio = Number(h.slice(0, 4))
  const f = (a) => `${a}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
  if (f(anio) < h) anio++
  return f(anio)
}

function aHora(hh, mm, marca, nocheSuelta) {
  hh = Number(hh); mm = Number(mm || 0)
  if (hh > 23 || mm > 59) return null
  const m = marca || ''
  if (/pm|p\.m|tarde|noche/.test(m) || (!m && nocheSuelta)) { if (hh < 12) hh += 12 }
  else if (/am|a\.m|manana|madrugada/.test(m)) { if (hh === 12) hh = 0 }
  // "a las 3" en un negocio casi siempre es de la tarde.
  else if (hh >= 1 && hh <= 7) hh += 12
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

function aMonto(num, unidad) {
  // Con unidad: "1,5 millones", "200 mil". Sin unidad: "$200.000".
  const n = unidad ? Number(num.replace(',', '.')) : Number(num.replace(/[.,]/g, ''))
  const mult = /mill|palo/.test(unidad || '') ? 1e6 : /mil|luca|k/.test(unidad || '') ? 1e3 : 1
  return Math.round(n * mult) || null
}

export function interpretar(linea, h = hoy()) {
  let txt = linea.trim()
  const quitar = re => {
    const m = plano(txt).match(re)
    if (!m) return null
    txt = (txt.slice(0, m.index) + ' ' + txt.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim()
    return m
  }
  let fecha = null, hora = null, monto = null

  // --- plata ---
  let m = quitar(/(?:por |de )?\$\s?(\d[\d.,]*)\s*(mil|millones|millon|k)?\b/)
    || quitar(/(?:por |de )?\b(\d+(?:[.,]\d+)?)\s*(mil|millones|millon|palos?|lucas?|k)\b/)
  if (m) monto = aMonto(m[1], m[2])

  // --- hora ---
  const noche = /\b(esta noche|en la noche|por la noche)\b/.test(plano(txt))
  m = quitar(/\b(?:a eso de |como a |tipo )?(?:a )?las? (\d{1,2})(?:[:.h](\d{2}))?(?: y (media|cuarto))?\s*(am|pm|a\.m\.?|p\.m\.?|de la (?:manana|tarde|noche|madrugada)|en la (?:manana|tarde|noche))?/)
    || quitar(/\b(\d{1,2})(?::(\d{2}))?(?: y (media|cuarto))?\s*(am|pm|a\.m\.?|p\.m\.?|de la (?:manana|tarde|noche|madrugada))/)
    || quitar(/\b(\d{1,2}):(\d{2})()()/)
  if (m) {
    const extra = m[3] === 'media' ? 30 : m[3] === 'cuarto' ? 15 : 0
    hora = aHora(m[1], Number(m[2] || 0) + extra, m[4], noche)
  } else if (quitar(/\b(al )?mediodia\b/)) hora = '12:00'

  // --- día ---
  if (quitar(/\bpasado manana\b/)) fecha = sumarDias(h, 2)
  else if (quitar(/\b(hoy|esta noche|esta tarde)\b/)) fecha = h
  else if (quitar(/\b(?<!(?:la|por la|de la|en la) )manana\b/)) fecha = sumarDias(h, 1)
  if (!fecha && (m = quitar(new RegExp(`\\b(?:el |este |esta |el proximo |el otro |proximo )?(${DIAS.join('|')})(?: que viene| de la otra semana| de la proxima semana)?\\b`)))) {
    fecha = proximoDia(h, DIAS.indexOf(m[1]), /^este /.test(m[0]))
    if (/otro|otra semana|proxima semana/.test(m[0]) && fecha <= sumarDias(h, 6)) fecha = sumarDias(fecha, 7)
  }
  if (!fecha && (m = quitar(new RegExp(`\\b(?:el )?(\\d{1,2}) de (${MESES.join('|')})\\b`)))) fecha = fechaDiaMes(h, Number(m[1]), MESES.indexOf(m[2]))
  if (!fecha && (m = quitar(/\b(?:el )?(\d{1,2})\/(\d{1,2})\b/))) fecha = fechaDiaMes(h, Number(m[1]), Number(m[2]) - 1)
  if (!fecha && (m = quitar(/\b(?:en|dentro de) (\d{1,2}|un|una|dos|tres) (dias?|semanas?)\b/))) {
    const n = { un: 1, una: 1, dos: 2, tres: 3 }[m[1]] || Number(m[1])
    fecha = sumarDias(h, /semana/.test(m[2]) ? n * 7 : n)
  }
  if (!fecha && quitar(/\b(la otra semana|la proxima semana|la semana que viene)\b/)) fecha = proximoDia(h, 0, false)
  if (!fecha && (m = quitar(/\bel (\d{1,2})\b(?! de la)/))) {
    // "el 20": de este mes, o del siguiente si ya pasó.
    const dia = Number(m[1]), [a, mes] = h.split('-').map(Number)
    const f = (aa, mm) => `${aa}-${String(mm).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    if (dia >= 1 && dia <= 31) fecha = f(a, mes) >= h ? f(a, mes) : mes === 12 ? f(a + 1, 1) : f(a, mes + 1)
  }
  quitar(/\b(en la|por la|de la) (manana|tarde|noche)\b/)

  // --- tipo ---
  const p = plano(txt)
  const tipo = (TIPO.find(([, re]) => re.test(p)) || ['pendiente'])[0]

  // --- título limpio ---
  let titulo = txt
    .replace(/^(?:(?:y|que|ah|bueno|entonces|tambien|recordar|recuerdame|acordarme de|no olvidar|no olvidarme de|anotar|anota|apunta|tengo que|hay que|debo|necesito|me toca|para)\s+)+/i, '')
    .replace(/\s+(?:a|el|la|para|de|y|en|con|por)$/i, '')
    .replace(/^[,:\-\s]+|[,:\-\s]+$/g, '')
    .replace(/\s+,/g, ',')
  titulo = titulo.charAt(0).toUpperCase() + titulo.slice(1)
  return { titulo: titulo.slice(0, 120) || linea.trim().slice(0, 120), fecha, hora, tipo, monto, sinFecha: !fecha }
}
