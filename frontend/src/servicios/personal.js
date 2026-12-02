// Utilidades del cronograma: fechas sin zona horaria y turnos con lo que
// está pendiente por enviar ya aplicado (para moverlos sin señal).
import { sumarDias } from '../utils/formato'

export const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
export const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

const aFecha = s => new Date(s + 'T12:00:00Z')
export const diaSemana = s => ((aFecha(s).getUTCDay() + 6) % 7) + 1 // 1 = lunes
export const lunesDe = s => sumarDias(s, 1 - diaSemana(s))
export const diaDelMes = s => Number(s.slice(8))
export const nombreMes = s => MESES[Number(s.slice(5, 7)) - 1]

// Rango que muestra cada vista: la semana, o el mes completo en semanas.
export function rangoDe(vista, ancla) {
  if (vista === 'semana') { const l = lunesDe(ancla); return [l, sumarDias(l, 6)] }
  const primero = ancla.slice(0, 8) + '01'
  const d = aFecha(primero)
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10)
  return [lunesDe(primero), sumarDias(lunesDe(ultimo), 6)]
}

export function diasDe(desde, hasta) {
  const out = []
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) out.push(f)
  return out
}

// '21:30' -> '9:30p', '10:00' -> '10a'
export function horaCorta(h) {
  if (!h) return ''
  const [hh, mm] = h.split(':').map(Number)
  const h12 = hh % 12 || 12
  return `${h12}${mm ? ':' + String(mm).padStart(2, '0') : ''}${hh < 12 ? 'a' : 'p'}`
}

// Horas de un turno (si termina antes de empezar, pasa la medianoche).
export function horasDe(t) {
  const [a, b] = [t.hora_inicio, t.hora_fin].map(x => { const [h, m] = x.split(':').map(Number); return h * 60 + m })
  return ((b - a + 1440) % 1440 || 1440) / 60
}

export const refTurno = t => t.client_uuid || String(t.id)
const coincide = (t, ref) => t.client_uuid === ref || String(t.id) === ref

// Aplica escrituras pendientes (cola sin señal o en vuelo) sobre los turnos.
export function aplicarTurnos(turnos, ops, negocioId) {
  if (!turnos) return turnos
  let lista = turnos.map(t => ({ ...t }))
  for (const p of ops) {
    if (p.error) continue
    const b = p.cuerpo
    if (p.ruta === '/turnos' && Number(b.negocio_id) === Number(negocioId)) {
      if (!lista.some(t => t.client_uuid === b.client_uuid)) {
        lista.push({ id: null, client_uuid: b.client_uuid, empleado_id: Number(b.empleado_id), negocio_id: Number(b.negocio_id),
          fecha: b.fecha, hora_inicio: b.hora_inicio, hora_fin: b.hora_fin, nota: b.nota || null, origen: 'manual', pagado: false, pendiente: true })
      }
      continue
    }
    const m = p.ruta.match(/^\/turnos\/([^/]+)(\/quitar)?$/)
    if (!m || m[1] === 'copiar-semana') continue
    if (m[2]) { lista = lista.filter(t => !coincide(t, m[1])); continue }
    const t = lista.find(x => coincide(x, m[1]))
    if (!t) continue
    for (const k of ['fecha', 'hora_inicio', 'hora_fin', 'nota']) if (b[k] !== undefined) t[k] = b[k]
    if (b.empleado_id !== undefined) t.empleado_id = Number(b.empleado_id)
    t.origen = 'manual'
    t.pendiente = true
  }
  return lista.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora_inicio.localeCompare(b.hora_inicio))
}

// Horario por defecto para un turno nuevo: el fijo de ese día, el último
// que tuvo la persona, o uno típico del negocio.
export function horarioSugerido(empleado, fecha, turnos, negocio) {
  const fijo = empleado.horarios?.find(h => h.dia_semana === diaSemana(fecha))
  if (fijo) return [fijo.hora_inicio, fijo.hora_fin]
  const ultimo = [...(turnos || [])].reverse().find(t => t.empleado_id === empleado.id)
  if (ultimo) return [ultimo.hora_inicio, ultimo.hora_fin]
  return negocio?.tipo === 'discoteca' ? ['21:00', '03:00'] : ['10:00', '18:00']
}

export const FORMAS_PAGO = { por_turno: 'Por turno', semanal: 'Semanal', quincenal: 'Quincenal', mensual: 'Mensual' }
