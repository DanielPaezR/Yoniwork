// Cronograma de turnos con vista semanal (por defecto) y mensual.
//
// Se arrastra con el dedo: mantener presionado un nombre de la paleta (o un
// turno) y soltarlo en un día crea (o mueve) el turno. Tocar un turno lo
// abre para cambiar horas. Funciona sin señal: los cambios quedan en la cola
// y se ven aplicados al instante.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Trash2, CloudOff, Check, Copy, AlertTriangle, Hand } from 'lucide-react'
import { useDatos, usePendientes, escribir, pedir, uuid } from '../servicios/api'
import { Hoja, Campo } from './InventarioHojas'
import { hoy, sumarDias } from '../utils/formato'
import {
  DIAS, DIAS_LARGOS, rangoDe, diasDe, diaSemana, diaDelMes, nombreMes, horaCorta, horasDe,
  refTurno, aplicarTurnos, horarioSugerido,
} from '../servicios/personal'

// ---------- arrastrar y soltar (dedo y mouse) ----------
function useArrastre(alSoltar) {
  const [fantasma, setFantasma] = useState(null)
  const s = useRef(null)
  const ultimo = useRef(0)
  const cb = useRef(alSoltar)
  cb.current = alSoltar
  const activarRef = useRef(null)

  useEffect(() => {
    const zona = (x, y) => document.elementFromPoint(x, y)?.closest('[data-soltar]')?.getAttribute('data-soltar') || null
    const pintar = () => {
      const x = s.current
      setFantasma(x?.activo ? { etiqueta: x.etiqueta, color: x.color, x: x.x, y: x.y, sobre: x.sobre, dato: x.dato } : null)
    }
    const fin = () => { if (s.current) clearTimeout(s.current.timer); s.current = null; pintar() }
    const activar = () => {
      const x = s.current
      if (!x) return
      x.activo = true
      x.sobre = zona(x.x, x.y)
      navigator.vibrate?.(12)
      pintar()
    }
    activarRef.current = activar
    const mover = e => {
      const x = s.current
      if (!x || e.pointerId !== x.id) return
      x.x = e.clientX; x.y = e.clientY
      if (!x.activo) {
        const d = Math.hypot(x.x - x.x0, x.y - x.y0)
        // Con el dedo, moverse antes de tiempo es desplazar la pantalla.
        if (x.tactil) { if (d > 10) fin() } else if (d > 6) activar()
        return
      }
      x.sobre = zona(x.x, x.y)
      pintar()
    }
    const soltar = e => {
      const x = s.current
      if (!x || e.pointerId !== x.id) return
      if (x.activo) {
        ultimo.current = Date.now()
        if (x.sobre) cb.current(x.dato, x.sobre)
      }
      fin()
    }
    // Mientras se arrastra, el dedo no desplaza la página.
    const tocar = e => { if (s.current?.activo) e.preventDefault() }
    // Cerca de los bordes la página se desplaza sola.
    const intervalo = setInterval(() => {
      const x = s.current
      if (!x?.activo) return
      if (x.y < 70) window.scrollBy(0, -10)
      else if (x.y > window.innerHeight - 120) window.scrollBy(0, 10)
      else return
      x.sobre = zona(x.x, x.y)
      pintar()
    }, 16)
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', fin)
    window.addEventListener('touchmove', tocar, { passive: false })
    return () => {
      clearInterval(intervalo)
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      window.removeEventListener('pointercancel', fin)
      window.removeEventListener('touchmove', tocar)
    }
  }, [])

  const tomar = (dato, etiqueta, color) => ({
    onPointerDown: e => {
      if (e.button > 0) return
      const tactil = e.pointerType !== 'mouse'
      s.current = { id: e.pointerId, dato, etiqueta, color, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, tactil, activo: false }
      if (tactil) s.current.timer = setTimeout(() => activarRef.current(), 250)
    },
    onContextMenu: e => e.preventDefault(),
  })
  const fueArrastre = () => Date.now() - ultimo.current < 350
  return { fantasma, tomar, fueArrastre }
}

const iniciales = n => n.split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()

// ---------- cronograma ----------
export default function Cronograma({ negocioId, negocio }) {
  const h = hoy()
  const [vista, setVistaEstado] = useState(() => { try { return localStorage.getItem('crono_vista') || 'semana' } catch { return 'semana' } })
  const [ancla, setAncla] = useState(h)
  const [desde, hasta] = rangoDe(vista, ancla)
  const { datos, recargar, desdeCache, en } = useDatos(`/turnos?negocio_id=${negocioId}&desde=${desde}&hasta=${hasta}`)
  const { datos: empleados } = useDatos(`/empleados?negocio_id=${negocioId}`)
  const pendientes = usePendientes()
  const [locales, setLocales] = useState([])
  const [editando, setEditando] = useState(null)
  const [copiando, setCopiando] = useState(false)

  const setVista = v => { setVistaEstado(v); try { localStorage.setItem('crono_vista', v) } catch {} }
  const turnos = useMemo(() => aplicarTurnos(datos?.turnos, [...pendientes, ...locales], negocioId) || [], [datos, pendientes, locales, negocioId])
  const porEmpleado = useMemo(() => new Map((empleados || []).map(e => [e.id, e])), [empleados])
  const porDia = useMemo(() => {
    const m = new Map()
    for (const t of turnos) { if (!m.has(t.fecha)) m.set(t.fecha, []); m.get(t.fecha).push(t) }
    return m
  }, [turnos])
  const cruces = useMemo(() => {
    const m = new Map()
    for (const o of datos?.otros_negocios || []) m.set(`${o.empleado_id}|${o.fecha}`, o)
    return m
  }, [datos])

  async function enviar(ruta, cuerpo, metodo, descripcion) {
    const op = { ruta, metodo, cuerpo: { ...cuerpo, client_uuid: cuerpo.client_uuid || uuid() }, creado: Date.now() }
    setLocales(l => [...l, op])
    try {
      await escribir(ruta, op.cuerpo, { metodo, descripcion })
      await recargar()
    } catch (e) {
      alert(e.message)
    } finally {
      setLocales(l => l.filter(x => x !== op))
    }
  }

  const nombre = id => porEmpleado.get(id)?.nombre || 'Alguien'
  const crear = (empleado, fecha, horas, nota) => {
    const [ini, fin] = horas || horarioSugerido(empleado, fecha, turnos, negocio)
    return enviar('/turnos', { negocio_id: negocioId, empleado_id: empleado.id, fecha, hora_inicio: ini, hora_fin: fin, nota: nota || undefined }, 'POST',
      `Turno de ${empleado.nombre} el ${fecha.slice(8)}/${fecha.slice(5, 7)}`)
  }
  const cambiar = (t, cambios, texto) => enviar(`/turnos/${refTurno(t)}`, cambios, 'PATCH', texto || `Cambio de turno de ${nombre(t.empleado_id)}`)
  const quitar = t => enviar(`/turnos/${refTurno(t)}/quitar`, {}, 'POST', `Quitar turno de ${nombre(t.empleado_id)}`)

  const { fantasma, tomar, fueArrastre } = useArrastre((dato, destino) => {
    if (dato.tipo === 'turno') {
      const t = dato.turno
      if (t.pagado) return alert('Ese turno ya se pagó: no se puede mover')
      if (destino === '__quitar') return quitar(t)
      if (destino !== t.fecha) cambiar(t, { fecha: destino }, `Mover turno de ${nombre(t.empleado_id)}`)
    } else if (destino !== '__quitar') {
      const ya = (porDia.get(destino) || []).some(t => t.empleado_id === dato.empleado.id)
      if (ya && !confirm(`${dato.empleado.nombre} ya tiene turno ese día. ¿Agregar otro?`)) return
      crear(dato.empleado, destino)
    }
  })

  async function copiarSemanaAnterior() {
    if (!confirm('Se copian los turnos de la semana pasada a esta (sin repetir a quien ya tenga turno ese día). ¿Sigo?')) return
    setCopiando(true)
    try {
      const r = await pedir('POST', '/turnos/copiar-semana', { negocio_id: negocioId, desde: sumarDias(desde, -7), hacia: desde })
      await recargar()
      alert(r.copiados ? `Listo: ${r.copiados} turno${r.copiados === 1 ? '' : 's'} copiados.` : 'No había nada nuevo para copiar.')
    } catch (e) {
      alert(e.message === 'Sin conexión' ? 'Necesitas señal para copiar la semana.' : e.message)
    } finally { setCopiando(false) }
  }

  const mover = n => setAncla(a => (vista === 'semana' ? sumarDias(a, 7 * n) : (() => {
    const d = new Date(a.slice(0, 8) + '15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10)
  })()))
  const titulo = vista === 'semana'
    ? `${diaDelMes(desde)} ${desde.slice(5, 7) !== hasta.slice(5, 7) ? nombreMes(desde).slice(0, 3) + ' ' : ''}– ${diaDelMes(hasta)} ${nombreMes(hasta).slice(0, 3)}`
    : `${nombreMes(ancla)} ${ancla.slice(0, 4)}`
  const enRango = vista === 'semana' ? [desde, hasta] : [ancla.slice(0, 8) + '01', rangoDe('mes', ancla)[1]]
  const activos = (empleados || []).filter(e => e.activo !== false)

  // Horas por persona en lo que se ve (en el mes, solo los días del mes).
  const resumen = useMemo(() => {
    const m = new Map()
    for (const t of turnos) {
      if (vista === 'mes' && t.fecha.slice(0, 7) !== ancla.slice(0, 7)) continue
      const x = m.get(t.empleado_id) || { turnos: 0, horas: 0 }
      x.turnos++; x.horas += horasDe(t)
      m.set(t.empleado_id, x)
    }
    return m
  }, [turnos, vista, ancla])

  const chipTurno = t => {
    const e = porEmpleado.get(t.empleado_id)
    const cruce = cruces.get(`${t.empleado_id}|${t.fecha}`)
    return (
      <button key={refTurno(t)} className={`turno-chip ${t.pendiente ? 'pendiente' : ''} ${t.pagado ? 'pagado' : ''}`}
        style={{ '--color': e?.color || '#8fcdf3' }}
        {...tomar({ tipo: 'turno', turno: t }, e?.nombre || '', e?.color)}
        onClick={() => !fueArrastre() && setEditando(t)}>
        <strong>{e?.nombre.split(' ')[0] || '¿?'}</strong>
        <span>{horaCorta(t.hora_inicio)}–{horaCorta(t.hora_fin)}</span>
        {t.pendiente && <CloudOff size={11} />}
        {t.pagado && <Check size={11} />}
        {cruce && <AlertTriangle size={11} className="aviso-cruce" aria-label={`También en ${cruce.negocio}`} />}
      </button>
    )
  }

  return (
    <>
      <div className="crono-barra">
        <div className="segmentos dos crono-vistas">
          <button className={`segmento ${vista === 'semana' ? 'activo' : ''}`} onClick={() => setVista('semana')}>Semana</button>
          <button className={`segmento ${vista === 'mes' ? 'activo' : ''}`} onClick={() => setVista('mes')}>Mes</button>
        </div>
        <div className="crono-nav">
          <button className="icono" onClick={() => mover(-1)} aria-label="Anterior"><ChevronLeft size={20} /></button>
          <strong>{titulo}</strong>
          <button className="icono" onClick={() => mover(1)} aria-label="Siguiente"><ChevronRight size={20} /></button>
          {!(h >= desde && h <= hasta) && <button className="chip" onClick={() => setAncla(h)}>Hoy</button>}
        </div>
      </div>
      {desdeCache && en && <p className="aviso">Sin señal: los cambios se guardan en el celular y se envían al volver.</p>}

      {activos.length > 0 && (
        <div className="paleta">
          <small className="tenue"><Hand size={12} /> Mantén presionado un nombre y suéltalo en un día</small>
          <div className="chips desplazable">
            {activos.map(e => (
              <button key={e.id} className="empleado-chip" style={{ '--color': e.color }}
                {...tomar({ tipo: 'empleado', empleado: e }, e.nombre, e.color)}>
                <span className="avatar">{iniciales(e.nombre)}</span>
                <span>{e.nombre.split(' ')[0]}</span>
                {resumen.get(e.id) && <small>{Math.round(resumen.get(e.id).horas)}h</small>}
              </button>
            ))}
          </div>
        </div>
      )}
      {empleados && activos.length === 0 && (
        <div className="vacio"><p>Todavía no hay personal en este negocio. Agrégalo en la pestaña <b>Equipo</b>.</p></div>
      )}

      {vista === 'semana' ? (
        <div className="semana">
          {diasDe(desde, hasta).map((f, i) => {
            const lista = porDia.get(f) || []
            return (
              <div key={f} data-soltar={f} className={`dia ${f === h ? 'hoy' : ''} ${f < h ? 'pasado' : ''} ${fantasma?.sobre === f ? 'sobre' : ''}`}>
                <div className="dia-nombre"><small>{DIAS[i]}</small><strong>{diaDelMes(f)}</strong></div>
                <div className="dia-turnos">
                  {lista.map(chipTurno)}
                  {!lista.length && <span className="dia-vacio">Sin turnos</span>}
                </div>
                <button className="dia-mas" onClick={() => setEditando({ nuevo: true, fecha: f })} aria-label={`Agregar turno el ${DIAS_LARGOS[i]}`}><Plus size={16} /></button>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="mes">
          {DIAS.map(d => <div key={d} className="mes-cab">{d}</div>)}
          {diasDe(desde, hasta).map(f => {
            const lista = porDia.get(f) || []
            const fuera = f.slice(0, 7) !== ancla.slice(0, 7)
            return (
              <div key={f} data-soltar={f}
                className={`mes-dia ${fuera ? 'fuera' : ''} ${f === h ? 'hoy' : ''} ${fantasma?.sobre === f ? 'sobre' : ''}`}
                onClick={() => { if (!fueArrastre()) { setAncla(f); setVista('semana') } }}>
                <span className="mes-num">{diaDelMes(f)}</span>
                <div className="mes-turnos">
                  {lista.slice(0, 4).map(t => {
                    const e = porEmpleado.get(t.empleado_id)
                    return (
                      <span key={refTurno(t)} className={`mes-turno ${t.pendiente ? 'pendiente' : ''}`} style={{ '--color': e?.color || '#8fcdf3' }}
                        {...tomar({ tipo: 'turno', turno: t }, e?.nombre || '', e?.color)}>
                        {e ? iniciales(e.nombre) : '?'}
                      </span>
                    )
                  })}
                  {lista.length > 4 && <small>+{lista.length - 4}</small>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {resumen.size > 0 && (
        <section className="tarjeta">
          <h3>Horas {vista === 'semana' ? 'de la semana' : `de ${nombreMes(ancla)}`}</h3>
          {[...resumen.entries()].sort((a, b) => b[1].horas - a[1].horas).map(([id, x]) => (
            <div key={id} className="fila-negocio">
              <span className="punto" style={{ background: porEmpleado.get(id)?.color }} />
              <span className="crece">{nombre(id)}</span>
              <small className="tenue">{x.turnos} turno{x.turnos === 1 ? '' : 's'}</small>
              <strong>{Math.round(x.horas * 10) / 10} h</strong>
            </div>
          ))}
        </section>
      )}

      {vista === 'semana' && (
        <button className="boton crece" onClick={copiarSemanaAnterior} disabled={copiando}>
          <Copy size={16} /> {copiando ? 'Copiando…' : 'Copiar turnos de la semana pasada'}
        </button>
      )}
      <div style={{ height: 24 }} />

      {fantasma && (
        <>
          <div className="arrastre-fantasma" style={{ left: fantasma.x, top: fantasma.y, '--color': fantasma.color }}>
            {fantasma.etiqueta}
            {fantasma.sobre && fantasma.sobre !== '__quitar' && <small> → {DIAS[diaSemana(fantasma.sobre) - 1]} {diaDelMes(fantasma.sobre)}</small>}
          </div>
          {fantasma.dato.tipo === 'turno' && (
            <div data-soltar="__quitar" className={`zona-quitar ${fantasma.sobre === '__quitar' ? 'sobre' : ''}`}>
              <Trash2 size={18} /> Suelta aquí para quitar el turno
            </div>
          )}
        </>
      )}

      {editando && (
        <EditarTurno turno={editando} empleados={activos} turnos={turnos} negocio={negocio}
          alCerrar={() => setEditando(null)}
          alGuardar={(cambios) => {
            setEditando(null)
            if (editando.nuevo) crear(porEmpleado.get(Number(cambios.empleado_id)), cambios.fecha, [cambios.hora_inicio, cambios.hora_fin], cambios.nota)
            else cambiar(editando, cambios)
          }}
          alQuitar={() => { setEditando(null); quitar(editando) }} />
      )}
    </>
  )
}

// ---------- hoja de un turno ----------
function EditarTurno({ turno, empleados, turnos, negocio, alCerrar, alGuardar, alQuitar }) {
  const [f, setF] = useState(() => ({
    empleado_id: turno.empleado_id || null,
    fecha: turno.fecha,
    hora_inicio: turno.hora_inicio || '',
    hora_fin: turno.hora_fin || '',
    nota: turno.nota || '',
  }))
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const elegir = e => {
    const [ini, fin] = horarioSugerido(e, f.fecha, turnos, negocio)
    setF(x => ({ ...x, empleado_id: e.id, hora_inicio: turno.nuevo ? ini : x.hora_inicio, hora_fin: turno.nuevo ? fin : x.hora_fin }))
  }
  const listo = f.empleado_id && f.fecha && f.hora_inicio && f.hora_fin
  const horas = listo ? horasDe(f) : null
  const empleado = empleados.find(e => e.id === f.empleado_id)

  function guardar() {
    if (!listo) return alert('Elige la persona y las horas')
    const cambios = {}
    for (const k of ['empleado_id', 'fecha', 'hora_inicio', 'hora_fin', 'nota']) if (turno.nuevo || f[k] !== (turno[k] ?? '')) cambios[k] = f[k]
    alGuardar(cambios)
  }

  return (
    <Hoja titulo={turno.nuevo ? 'Nuevo turno' : `Turno de ${empleado?.nombre || ''}`} alCerrar={alCerrar}>
      {turno.pagado && <p className="aviso">Este turno ya se pagó: no se puede cambiar.</p>}
      <h3>Quién</h3>
      <div className="chips">
        {empleados.map(e => (
          <button key={e.id} className={`chip cuenta ${f.empleado_id === e.id ? 'activo' : ''}`} style={{ '--color': e.color }}
            onClick={() => elegir(e)} disabled={turno.pagado}>{e.nombre}</button>
        ))}
      </div>
      <Campo etiqueta="Día"><input className="campo" type="date" value={f.fecha} onChange={set('fecha')} disabled={turno.pagado} /></Campo>
      <div className="fila">
        <Campo etiqueta="Entra"><input className="campo" type="time" value={f.hora_inicio} onChange={set('hora_inicio')} disabled={turno.pagado} /></Campo>
        <Campo etiqueta="Sale"><input className="campo" type="time" value={f.hora_fin} onChange={set('hora_fin')} disabled={turno.pagado} /></Campo>
      </div>
      {horas !== null && <small className="tenue">{Math.round(horas * 10) / 10} horas{f.hora_fin <= f.hora_inicio ? ' (sale al día siguiente)' : ''}</small>}
      <Campo etiqueta="Nota"><input className="campo" value={f.nota} onChange={set('nota')} placeholder="Opcional: ej. evento, cubre a alguien" disabled={turno.pagado} /></Campo>
      {!turno.pagado && <button className="boton primario grande" onClick={guardar}>{turno.nuevo ? 'Agregar turno' : 'Guardar cambios'}</button>}
      {!turno.nuevo && !turno.pagado && <button className="boton peligro" onClick={() => confirm('¿Quitar este turno?') && alQuitar()}><Trash2 size={16} /> Quitar turno</button>}
    </Hoja>
  )
}
