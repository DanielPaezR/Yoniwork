// Tarjeta del inicio: lo de hoy en la agenda y cuánto hay mañana.
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ChevronRight, ListChecks } from 'lucide-react'
import { useDatos, usePendientes } from '../servicios/api'
import { hoy, sumarDias } from '../utils/formato'
import { rangoDe } from '../servicios/personal'
import { aplicarAgenda, tipoDe, ordenar, horario, faltaPara, refDe } from '../servicios/agenda'
import { aplicarListas, avance, sinVer, ordenarListas, refLista, cuandoEs } from '../servicios/listas'

export default function AgendaHoy() {
  const h = hoy()
  const [d, hs] = rangoDe('semana', h)
  // La misma ruta que la semana de la agenda: así sirve sin señal.
  const { datos, recargar } = useDatos(`/agenda?desde=${d}&hasta=${hs === h ? sumarDias(h, 1) : hs}`)
  // Lo que se anota desde el inicio aparece aquí sin recargar la página.
  useEffect(() => {
    window.addEventListener('agenda-cambio', recargar)
    return () => window.removeEventListener('agenda-cambio', recargar)
  }, [recargar])
  const pendientes = usePendientes()
  const { datos: datosListas } = useDatos('/listas')
  if (!datos) return null
  // Las listas con algo pendiente, a un toque desde el inicio.
  const listas = (aplicarListas(datosListas, pendientes) || [])
    .filter(l => !l.archivada && (avance(l).faltan > 0 || sinVer(l) > 0)).sort(ordenarListas).slice(0, 4)
  const todos = [...(aplicarAgenda(datos.compromisos, pendientes) || []), ...(datos.automaticos || [])]
  const deHoy = todos.filter(c => c.fecha === h).sort(ordenar)
  const manana = todos.filter(c => c.fecha === sumarDias(h, 1)).length
  const atrasados = (datos.atrasados || []).length

  return (
    <>
    <Link to="/agenda" className="tarjeta ag-hoy">
      <div className="fila-titulo">
        <h3><CalendarDays size={17} /> Tu agenda hoy</h3>
        <ChevronRight size={18} className="tenue" />
      </div>
      {deHoy.length === 0 && <p className="tenue">Nada para hoy.{manana ? '' : ' Toca para planear la semana.'}</p>}
      {deHoy.slice(0, 4).map(c => {
        const falta = !c.hecho && faltaPara(c)
        return (
          <div key={refDe(c)} className={`ag-hoy-fila ${c.hecho ? 'hecho' : ''}`} style={{ '--color': tipoDe(c.tipo).color }}>
            <span className="ag-hoy-hora">{c.hora_inicio ? horario(c).split(' – ')[0] : 'Hoy'}</span>
            <span className="crece">{tipoDe(c.tipo).emoji} {c.titulo}</span>
            {falta && <b className="ag-falta">{falta}</b>}
          </div>
        )
      })}
      {deHoy.length > 4 && <small className="tenue">y {deHoy.length - 4} más</small>}
      {(manana > 0 || atrasados > 0) && (
        <small className="tenue">
          {manana > 0 && `Mañana: ${manana} ${manana === 1 ? 'cosa' : 'cosas'}`}
          {manana > 0 && atrasados > 0 && ' · '}
          {atrasados > 0 && <b className="negativo">{atrasados} atrasad{atrasados === 1 ? 'a' : 'as'}</b>}
        </small>
      )}
    </Link>
    {listas.length > 0 && (
      <div className="ag-hoy-listas desplazable">
        <ListChecks size={16} className="tenue" />
        {listas.map(l => {
          const c = cuandoEs(l), n = sinVer(l)
          return (
            <Link key={refLista(l)} to={`/agenda?lista=${encodeURIComponent(refLista(l))}`} className={`ag-hoy-lista ${c?.pronto ? 'pronto' : ''}`}>
              {l.emoji || '📝'} {l.titulo}
              {n > 0 ? <b className="nuevos">🙋{n}</b> : <b>{avance(l).faltan}</b>}
            </Link>
          )
        })}
      </div>
    )}
    </>
  )
}
