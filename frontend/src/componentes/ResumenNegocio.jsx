// Tarjeta de Inicio para un negocio: solo lo de hoy (cuánto va, lo que hay en
// mesas, el evento y las reservas) y cómo cuadró el último cierre. Los
// gráficos y los platos están en Estadísticas.
import { Link } from 'react-router-dom'
import { TrendingUp, TrendingDown, ChevronRight, PartyPopper, CalendarHeart, ChartColumn } from 'lucide-react'
import { pesos, pesosCorto } from '../utils/formato'

const diaCorto = f => new Date(f + 'T12:00:00Z').toLocaleDateString('es-CO', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

// Variación en %: null si no hay con qué comparar.
function variacion(actual, anterior) {
  if (!anterior) return actual > 0 ? { texto: 'nuevo', sube: true } : null
  const p = Math.round(((actual - anterior) / anterior) * 100)
  return { texto: `${p > 0 ? '+' : ''}${p}%`, sube: p >= 0 }
}

function Variacion({ actual, anterior, sufijo }) {
  const v = variacion(actual, anterior)
  if (!v) return null
  const Icono = v.sube ? TrendingUp : TrendingDown
  return <span className={`variacion ${v.sube ? 'sube' : 'baja'}`}><Icono size={13} /> {v.texto}{sufijo ? ` ${sufijo}` : ''}</span>
}

const ESTADO_CAJA = {
  abierta: ['Caja abierta', 'azul'],
  cerrada: ['Cerró caja', 'verde'],
  recibida: ['Cerró caja', 'verde'], // datos guardados de antes
  sin_abrir: ['Sin abrir hoy', ''],
}

export default function ResumenNegocio({ n }) {
  const [texto, clase] = ESTADO_CAJA[n.caja.estado] || ESTADO_CAJA.sin_abrir
  const c = n.caja
  const cierre = n.ultimo_cierre
  const desde = c.desde && new Date(c.desde).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })
  const irACaja = () => { try { localStorage.setItem('negocio_caja', n.id) } catch {} }
  const irAEstadisticas = () => { irACaja(); try { localStorage.setItem('negocio_todos', '0') } catch {} }
  const dif = cierre ? Math.round(cierre.diferencia || 0) : 0

  return (
    <section className="tarjeta resumen-negocio" style={{ '--marca': n.color }}>
      <Link to="/caja" onClick={irACaja} className="resumen-cabeza">
        <span className="punto" style={{ background: n.color }} />
        <h3 className="crece">{n.nombre}</h3>
        <span className={`etiqueta ${c.olvidada ? 'roja' : clase}`}>{c.olvidada ? 'Caja abierta desde ayer' : texto}{c.estado === 'abierta' && !c.olvidada && desde ? ` · ${desde}` : ''}</span>
        <ChevronRight size={16} className="tenue" />
      </Link>

      <div className="resumen-hoy">
        <div>
          <small>Vendido hoy</small>
          <strong className="cifra-media">{pesos(c.ventas)}</strong>
          <span className="resumen-sub">
            <Variacion actual={c.ventas} anterior={n.mismo_dia_semana_pasada} sufijo="vs. el mismo día la semana pasada" />
            {!n.mismo_dia_semana_pasada && <span className="tenue">{c.cuentas} cuenta{c.cuentas === 1 ? '' : 's'}</span>}
          </span>
        </div>
        {c.estado === 'abierta' && c.abiertas > 0 && (
          <div className="derecha">
            <small>En mesas</small>
            <strong>{pesosCorto(c.abiertas_total)}</strong>
            <span className="tenue">{c.abiertas} abierta{c.abiertas === 1 ? '' : 's'}</span>
          </div>
        )}
      </div>

      {(n.evento || n.reservas) && (
        <div className="resumen-noche">
          {n.evento && <span><PartyPopper size={14} /> {n.evento.nombre}{n.evento.cobra_cover ? ` · cover ${pesosCorto(n.evento.cover)}` : ''}</span>}
          {n.reservas && (
            <Link to="/reservas"><CalendarHeart size={14} /> {n.reservas.cantidad} reserva{n.reservas.cantidad === 1 ? '' : 's'} · {n.reservas.personas} personas
              {n.reservas.llegaron ? ` · ${n.reservas.llegaron} llegaron` : ''}</Link>
          )}
        </div>
      )}

      {cierre && (
        <p className="resumen-cierre">
          Último cierre ({diaCorto(cierre.dia)}): {dif === 0 ? <span className="positivo">cuadró</span>
            : dif < 0 ? <span className="negativo">faltaron {pesos(-dif)}</span>
            : <span className="aviso-texto">sobraron {pesos(dif)}</span>}
        </p>
      )}

      <Link to="/estadisticas?periodo=semana" onClick={irAEstadisticas} className="resumen-ver">
        <ChartColumn size={16} />
        <span className="crece">Esta semana: <b>{pesosCorto(n.semana.actual)}</b> <Variacion actual={n.semana.actual} anterior={n.semana.anterior} /></span>
        <ChevronRight size={16} className="tenue" />
      </Link>
    </section>
  )
}
