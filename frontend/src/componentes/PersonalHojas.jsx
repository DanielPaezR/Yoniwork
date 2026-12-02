// Hojas de personal: ficha del empleado (con horario fijo) y pago de nómina.
// Requieren señal: tocan sueldos y dinero.
import { useState } from 'react'
import { Copy } from 'lucide-react'
import { useDatos, pedir, uuid } from '../servicios/api'
import { Hoja, Campo, ElegirPago, aPago } from './InventarioHojas'
import { pesos, aNumero, conPuntos, hoy, fechaCorta } from '../utils/formato'
import { DIAS, FORMAS_PAGO, horaCorta } from '../servicios/personal'

const avisar = e => alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar esto.' : e.message)
const COLORES = ['#e8833a', '#3a8ee8', '#2bb673', '#b04fd6', '#e85a7a', '#d6a800', '#17a2b8', '#6b5cff', '#8a6d3b', '#5c7080']

// "Mar–Vie 10a–6p · Sáb 11a–8p"
export function resumenHorario(horarios) {
  if (!horarios?.length) return ''
  const grupos = []
  for (const x of [...horarios].sort((a, b) => a.dia_semana - b.dia_semana)) {
    const g = grupos[grupos.length - 1]
    if (g && g.fin === x.dia_semana - 1 && g.ini_h === x.hora_inicio && g.fin_h === x.hora_fin) g.fin = x.dia_semana
    else grupos.push({ ini: x.dia_semana, fin: x.dia_semana, ini_h: x.hora_inicio, fin_h: x.hora_fin })
  }
  return grupos.map(g => `${DIAS[g.ini - 1]}${g.fin > g.ini ? '–' + DIAS[g.fin - 1] : ''} ${horaCorta(g.ini_h)}–${horaCorta(g.fin_h)}`).join(' · ')
}

export function EditarEmpleado({ empleado, negocioId, alCerrar, alGuardar }) {
  const { datos: negocios } = useDatos('/negocios')
  const nuevo = !!empleado.nuevo
  const [f, setF] = useState({
    nombre: empleado.nombre || '', telefono: empleado.telefono || '', cargo: empleado.cargo || '',
    negocio_id: empleado.negocio_id || negocioId, color: empleado.color || COLORES[Math.floor(Math.random() * COLORES.length)],
    forma_pago: empleado.forma_pago || 'quincenal', valor_pago: empleado.valor_pago || 0,
    fecha_inicio: empleado.fecha_inicio || hoy(), horario_fijo: empleado.horario_fijo ?? true,
  })
  // { 1: {on, ini, fin}, … 7 }
  const [dias, setDias] = useState(() => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(d => {
    const x = empleado.horarios?.find(h => h.dia_semana === d)
    return [d, { on: !!x, ini: x?.hora_inicio || '', fin: x?.hora_fin || '' }]
  })))
  const [enviando, setEnviando] = useState(false)
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const setDia = (d, k, v) => setDias(x => ({ ...x, [d]: { ...x[d], [k]: v } }))
  const tipoNegocio = negocios?.find(n => n.id === Number(f.negocio_id))?.tipo

  function alternarDia(d) {
    setDias(x => {
      const otro = Object.values(x).find(y => y.on && y.ini && y.fin)
      const def = otro ? [otro.ini, otro.fin] : tipoNegocio === 'discoteca' ? ['21:00', '03:00'] : ['10:00', '18:00']
      const actual = x[d]
      return { ...x, [d]: actual.on ? { ...actual, on: false } : { on: true, ini: actual.ini || def[0], fin: actual.fin || def[1] } }
    })
  }
  function copiarATodos() {
    const primero = Object.values(dias).find(y => y.on && y.ini && y.fin)
    if (!primero) return
    setDias(x => Object.fromEntries(Object.entries(x).map(([d, y]) => [d, y.on ? { ...y, ini: primero.ini, fin: primero.fin } : y])))
  }

  async function guardar() {
    if (!f.nombre.trim()) return alert('Escribe el nombre')
    const horarios = Object.entries(dias).filter(([, y]) => y.on && y.ini && y.fin)
      .map(([d, y]) => ({ dia_semana: Number(d), hora_inicio: y.ini, hora_fin: y.fin }))
    if (f.horario_fijo && !horarios.length && !confirm('No marcaste días de horario fijo. ¿Guardar así?')) return
    setEnviando(true)
    try {
      const cuerpo = { ...f, negocio_id: Number(f.negocio_id), valor_pago: Number(f.valor_pago) || 0, horarios: f.horario_fijo ? horarios : [] }
      if (nuevo) await pedir('POST', '/empleados', cuerpo)
      else await pedir('PUT', `/empleados/${empleado.id}`, cuerpo)
      alGuardar()
    } catch (e) { avisar(e) } finally { setEnviando(false) }
  }
  async function retirar() {
    if (!confirm(`¿${empleado.nombre} ya no trabaja? Se quitan sus turnos fijos de aquí en adelante; los pagos y turnos anteriores se conservan.`)) return
    await pedir('PUT', `/empleados/${empleado.id}`, { activo: false }).then(alGuardar).catch(avisar)
  }

  const etiquetaValor = { por_turno: 'Valor por turno', semanal: 'Valor por semana', quincenal: 'Valor por quincena', mensual: 'Sueldo mensual' }[f.forma_pago]
  return (
    <Hoja titulo={nuevo ? 'Nueva persona' : empleado.nombre} alCerrar={alCerrar}>
      <Campo etiqueta="Nombre"><input className="campo" value={f.nombre} onChange={set('nombre')} placeholder="Ej. Ana Gómez" /></Campo>
      <div className="fila">
        <Campo etiqueta="Cargo"><input className="campo" value={f.cargo} onChange={set('cargo')} placeholder="Mesero, cocina…" /></Campo>
        <Campo etiqueta="Celular"><input className="campo" inputMode="tel" value={f.telefono} onChange={set('telefono')} placeholder="Opcional" /></Campo>
      </div>
      <h3>Negocio principal</h3>
      <div className="chips">
        {(negocios || []).map(n => (
          <button key={n.id} className={`chip cuenta ${Number(f.negocio_id) === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
            onClick={() => setF(x => ({ ...x, negocio_id: n.id }))}>{n.nombre}</button>
        ))}
      </div>
      <h3>Color en el cronograma</h3>
      <div className="colores">
        {COLORES.map(c => (
          <button key={c} className={`color ${f.color === c ? 'activo' : ''}`} style={{ background: c }} onClick={() => setF(x => ({ ...x, color: c }))} aria-label={`Color ${c}`} />
        ))}
      </div>

      <h3>Pago</h3>
      <div className="chips">
        {Object.entries(FORMAS_PAGO).map(([k, t]) => (
          <button key={k} className={`chip ${f.forma_pago === k ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, forma_pago: k }))}>{t}</button>
        ))}
      </div>
      <div className="fila">
        <Campo etiqueta={etiquetaValor}>
          <input className="campo" inputMode="numeric" value={conPuntos(f.valor_pago)} onChange={e => setF(x => ({ ...x, valor_pago: aNumero(e.target.value) }))} placeholder="$ 0" />
        </Campo>
        <Campo etiqueta="Trabaja desde"><input className="campo" type="date" value={f.fecha_inicio} onChange={set('fecha_inicio')} /></Campo>
      </div>
      <small className="tenue">
        {f.forma_pago === 'por_turno' ? 'Se le debe cada turno trabajado que no se haya pagado.'
          : f.forma_pago === 'quincenal' ? 'Se paga el 15 y el último día de cada mes.'
          : f.forma_pago === 'semanal' ? 'Se paga el domingo de cada semana.' : 'Se paga el último día del mes.'}
      </small>

      <label className="interruptor">
        <input type="checkbox" checked={f.horario_fijo} onChange={e => setF(x => ({ ...x, horario_fijo: e.target.checked }))} />
        Tiene horario fijo (sus turnos se llenan solos cada semana)
      </label>
      {f.horario_fijo && (
        <div className="horario-fijo">
          {[1, 2, 3, 4, 5, 6, 7].map(d => (
            <div key={d} className={`horario-dia ${dias[d].on ? 'on' : ''}`}>
              <button className={`chip ${dias[d].on ? 'activo' : ''}`} onClick={() => alternarDia(d)}>{DIAS[d - 1]}</button>
              {dias[d].on ? (
                <>
                  <input className="campo" type="time" value={dias[d].ini} onChange={e => setDia(d, 'ini', e.target.value)} aria-label={`Entra ${DIAS[d - 1]}`} />
                  <span className="tenue">a</span>
                  <input className="campo" type="time" value={dias[d].fin} onChange={e => setDia(d, 'fin', e.target.value)} aria-label={`Sale ${DIAS[d - 1]}`} />
                </>
              ) : <small className="tenue">Descansa</small>}
            </div>
          ))}
          <button className="boton chico" onClick={copiarATodos}><Copy size={14} /> Mismo horario todos los días marcados</button>
        </div>
      )}

      <button className="boton primario grande" onClick={guardar} disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button>
      {!nuevo && empleado.activo !== false && <button className="boton peligro" onClick={retirar}>Ya no trabaja aquí</button>}
      {!nuevo && empleado.activo === false && (
        <button className="boton" onClick={() => pedir('PUT', `/empleados/${empleado.id}`, { activo: true }).then(alGuardar).catch(avisar)}>Volver a activar</button>
      )}
    </Hoja>
  )
}

export function PagarNomina({ item, esAdmin, alCerrar, alGuardar }) {
  const [monto, setMonto] = useState(item.monto || item.valor_pago || 0)
  const [pago, setPago] = useState(esAdmin ? null : 'caja')
  const [notas, setNotas] = useState('')
  const [enviando, setEnviando] = useState(false)
  const porTurno = item.forma_pago === 'por_turno'

  async function pagar() {
    if (!(monto > 0)) return alert('Escribe cuánto se paga')
    if (!aPago(pago)) return alert('Elige con qué se paga')
    setEnviando(true)
    try {
      await pedir('POST', '/nomina/pagar', {
        empleado_id: item.empleado_id, negocio_id: item.negocio_id, monto, notas,
        desde: item.desde, hasta: item.hasta, ...aPago(pago), client_uuid: uuid(),
      })
      alGuardar()
    } catch (e) { avisar(e) } finally { setEnviando(false) }
  }

  return (
    <Hoja titulo={`Pagar a ${item.nombre}`} alCerrar={alCerrar}>
      <p className="tenue">
        {porTurno
          ? `${item.turnos} turno${item.turnos === 1 ? '' : 's'} (${item.fechas.map(f => fechaCorta(f)).join(', ')}) × ${pesos(item.valor_pago)}`
          : `${FORMAS_PAGO[item.forma_pago]}: del ${fechaCorta(item.desde)} al ${fechaCorta(item.hasta)}`}
      </p>
      <Campo etiqueta="Valor a pagar">
        <input className="campo monto-grande" inputMode="numeric" value={conPuntos(monto)} onChange={e => setMonto(aNumero(e.target.value))} />
      </Campo>
      {monto !== item.monto && item.monto > 0 && <small className="tenue">Lo calculado era {pesos(item.monto)}. Anota abajo el motivo del cambio (adelanto, descuento, extra…).</small>}
      <h3>Con qué se paga</h3>
      <ElegirPago esAdmin={esAdmin} valor={pago} onChange={setPago} negocioId={item.negocio_id} sinDespues />
      {pago === 'caja' && <small className="tenue">Queda como gasto de la caja de hoy (la caja debe estar abierta).</small>}
      <Campo etiqueta="Nota"><input className="campo" value={notas} onChange={e => setNotas(e.target.value)} placeholder="Opcional" /></Campo>
      <button className="boton exito grande" onClick={pagar} disabled={enviando}>{enviando ? 'Pagando…' : `Pagar ${pesos(monto)}`}</button>
    </Hoja>
  )
}
