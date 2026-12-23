// Hora de entrega de un domicilio o de un pedido para llevar: lo antes posible o una hora de hoy, cada
// 15 minutos. Se guarda como texto ("Para las 12:30 p. m."), igual para el
// cliente que pide por el enlace y para el personal.
import { Clock } from 'lucide-react'

export const YA = 'Lo antes posible'
const CIERRE = 22 * 60
const texto = min => {
  const h = Math.floor(min / 60), h12 = h % 12 || 12
  return `Para la${h12 === 1 ? '' : 's'} ${h12}:${String(min % 60).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`
}
// Horas que quedan hoy, dejando `margen` minutos para prepararlo.
export function horasEntrega(margen = 30, ahora = new Date()) {
  const lista = []
  const desde = ahora.getHours() * 60 + ahora.getMinutes() + margen
  for (let m = Math.ceil(desde / 15) * 15; m <= CIERRE; m += 15) lista.push(texto(m))
  return lista
}
// La hora para mostrarla, o '' si es lo antes posible.
export const horaDe = c => (c.para_cuando && c.para_cuando !== YA ? c.para_cuando : '')
export const horaPasada = v => !!v && v !== YA && !horasEntrega(0).includes(v)

export default function HoraEntrega({ valor, alCambiar, titulo = 'Hora de entrega' }) {
  const v = valor || YA
  const horas = horasEntrega()
  return (
    <label className={`hora-entrega ${v === YA ? '' : 'elegida'}`}>
      <Clock size={18} />
      <span>{titulo}</span>
      <select value={v} onChange={e => alCambiar(e.target.value)}>
        <option>{YA}</option>
        {v !== YA && !horas.includes(v) && <option>{v}</option>}
        {horas.map(h => <option key={h}>{h}</option>)}
      </select>
    </label>
  )
}
