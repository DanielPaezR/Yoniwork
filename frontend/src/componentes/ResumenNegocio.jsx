// Tarjeta de Inicio para un negocio: cómo va hoy, la semana contra la
// semana pasada (al mismo día), las ventas de los últimos 14 días, el
// último cierre y lo que más se vende.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TrendingUp, TrendingDown, ChevronRight, PartyPopper, CalendarHeart } from 'lucide-react'
import { pesos, pesosCorto } from '../utils/formato'

const diaCorto = f => new Date(f + 'T12:00:00Z').toLocaleDateString('es-CO', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const inicial = f => new Date(f + 'T12:00:00Z').toLocaleDateString('es-CO', { timeZone: 'UTC', weekday: 'narrow' }).toUpperCase()

// Variación en %: null si no hay con qué comparar.
export function variacion(actual, anterior) {
  if (!anterior) return actual > 0 ? { texto: 'nuevo', sube: true } : null
  const p = Math.round(((actual - anterior) / anterior) * 100)
  return { texto: `${p > 0 ? '+' : ''}${p}%`, sube: p >= 0 }
}

export function Variacion({ actual, anterior, sufijo }) {
  const v = variacion(actual, anterior)
  if (!v) return null
  const Icono = v.sube ? TrendingUp : TrendingDown
  return <span className={`variacion ${v.sube ? 'sube' : 'baja'}`}><Icono size={13} /> {v.texto}{sufijo ? ` ${sufijo}` : ''}</span>
}

const ESTADO_CAJA = {
  abierta: ['Caja abierta', 'azul'],
  cerrada: ['Cerró caja · por recibir', 'amarilla'],
  recibida: ['Cerró caja', 'verde'],
  sin_abrir: ['Sin abrir hoy', ''],
}

function Barras({ dias, lunes, hoy }) {
  const [elegido, setElegido] = useState(hoy)
  const max = Math.max(...dias.map(d => d.ventas), 1)
  const sel = dias.find(d => d.fecha === elegido) || dias[dias.length - 1]
  return (
    <div className="grafica-dias">
      <div className="grafica-dato" aria-live="polite">
        <span>{diaCorto(sel.fecha)}{sel.fecha === hoy ? ' (hoy)' : ''}</span>
        <strong>{sel.ventas ? pesos(sel.ventas) : 'Sin ventas'}</strong>
      </div>
      <div className="barras" role="list" aria-label="Ventas de los últimos 14 días">
        {dias.map(d => (
          <button key={d.fecha} role="listitem"
            className={`columna-dia ${d.fecha >= lunes ? 'esta-semana' : ''} ${d.fecha === sel.fecha ? 'elegida' : ''}`}
            aria-label={`${diaCorto(d.fecha)}: ${pesos(d.ventas)}`}
            onClick={e => { e.preventDefault(); setElegido(d.fecha) }}>
            <span className="barra-relleno" style={{ height: d.ventas ? `${Math.max(4, (d.ventas / max) * 100)}%` : 0 }} />
            <small>{inicial(d.fecha)}</small>
          </button>
        ))}
      </div>
      <div className="grafica-leyenda">
        <span><i className="muestra" /> semana pasada</span>
        <span><i className="muestra esta-semana" /> esta semana</span>
      </div>
    </div>
  )
}

export default function ResumenNegocio({ n, hoy, lunes }) {
  const [texto, clase] = ESTADO_CAJA[n.caja.estado] || ESTADO_CAJA.sin_abrir
  const c = n.caja
  const cierre = n.ultimo_cierre
  const desde = c.desde && new Date(c.desde).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })
  const irACaja = () => { try { localStorage.setItem('negocio_caja', n.id) } catch {} }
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

      <div className="resumen-semana">
        <div>
          <small>Esta semana</small>
          <strong>{pesosCorto(n.semana.actual)}</strong>
        </div>
        <div>
          <small>Semana pasada, al mismo día</small>
          <strong className="tenue-fuerte">{pesosCorto(n.semana.anterior)}</strong>
        </div>
        <Variacion actual={n.semana.actual} anterior={n.semana.anterior} />
      </div>

      <Barras dias={n.dias} lunes={lunes} hoy={hoy} />

      {cierre && (
        <p className="resumen-cierre">
          Último cierre ({diaCorto(cierre.dia)}): {dif === 0 ? <span className="positivo">cuadró</span>
            : dif < 0 ? <span className="negativo">faltaron {pesos(-dif)}</span>
            : <span className="aviso-texto">sobraron {pesos(dif)}</span>}
          {cierre.estado === 'cerrado' && <span className="tenue"> · falta recibirla</span>}
        </p>
      )}

      {n.platos.length > 0 && (
        <div className="resumen-platos">
          <small>Lo que más sale esta semana</small>
          {n.platos.map((p, i) => (
            <div key={p.nombre} className="plato-top">
              <span className="puesto">{i + 1}</span>
              <span className="crece">{p.nombre}</span>
              <strong>{p.semana}</strong>
              <span className={`flecha ${p.semana > p.antes ? 'sube' : p.semana < p.antes ? 'baja' : ''}`}
                title={`Semana pasada al mismo día: ${p.antes}`}>
                {p.semana > p.antes ? '▲' : p.semana < p.antes ? '▼' : '='}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
