import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, Users, Wallet, ChevronRight, Undo2 } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import Cronograma from '../componentes/Cronograma'
import { EditarEmpleado, PagarNomina, resumenHorario } from '../componentes/PersonalHojas'
import { useDatos, pedir, sesion } from '../servicios/api'
import { negocioCaja } from '../servicios/caja'
import { pesos, pesosCorto, fechaCorta, hace } from '../utils/formato'
import { FORMAS_PAGO } from '../servicios/personal'

export default function Personal() {
  const usuario = sesion.usuario()
  const esAdmin = usuario?.rol === 'admin'
  const [params, setParams] = useSearchParams()
  const pestanas = [['cronograma', 'Cronograma'], ['nomina', 'Pagos'], ...(esAdmin ? [['equipo', 'Equipo']] : [])]
  const pestana = params.get('ver') || 'cronograma'
  const { datos: negocios } = useDatos('/negocios')
  const [negocioId, setNegocioId] = useState(negocioCaja())
  const id = negocioId || negocios?.[0]?.id || null
  const negocio = negocios?.find(n => n.id === id)

  function elegir(nid) {
    try { localStorage.setItem('negocio_caja', nid) } catch {}
    setNegocioId(nid)
  }

  return (
    <>
      <Cabecera titulo="Personal" ayuda="personal" />
      {esAdmin && (
        <div className="chips desplazable">
          {(negocios || []).map(n => (
            <button key={n.id} className={`chip cuenta ${id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
              onClick={() => elegir(n.id)}>{n.nombre}</button>
          ))}
        </div>
      )}
      <div className={`segmentos ${pestanas.length === 2 ? 'dos' : ''}`}>
        {pestanas.map(([k, t]) => (
          <button key={k} className={`segmento ${pestana === k ? 'activo' : ''}`} onClick={() => setParams({ ver: k }, { replace: true })}>{t}</button>
        ))}
      </div>
      {id && pestana === 'cronograma' && <Cronograma negocioId={id} negocio={negocio} key={'c' + id} />}
      {id && pestana === 'nomina' && <Nomina negocioId={id} esAdmin={esAdmin} key={'n' + id} />}
      {id && pestana === 'equipo' && esAdmin && <Equipo negocioId={id} key={'e' + id} />}
    </>
  )
}

// ---------- pagos de nómina ----------
function estadoTexto(x) {
  if (x.estado === 'vencido') {
    const otros = x.periodos_vencidos - 1
    return [`Venció ${x.dias === -1 ? 'ayer' : `hace ${-x.dias} días`}${otros > 0 ? ` (y ${otros} periodo${otros === 1 ? '' : 's'} más)` : ''}`, 'roja']
  }
  if (x.estado === 'hoy') return ['Se paga hoy', 'amarilla']
  if (x.estado === 'pendiente') return [`${x.turnos} turno${x.turnos === 1 ? '' : 's'} sin pagar`, 'amarilla']
  if (x.estado === 'proximo') return [`En ${x.dias} día${x.dias === 1 ? '' : 's'} · ${fechaCorta(x.fecha_pago)}`, '']
  return ['Al día', 'verde']
}

function Nomina({ negocioId, esAdmin }) {
  const { datos, recargar, desdeCache, en } = useDatos(`/nomina?negocio_id=${negocioId}`)
  const { datos: pagos, recargar: recargarPagos } = useDatos(`/nomina/pagos?negocio_id=${negocioId}`)
  const [pagando, setPagando] = useState(null)
  if (!datos) return <p className="tenue">Cargando…</p>
  const todo = () => { recargar(); recargarPagos() }

  async function anular(p) {
    if (!confirm(`¿Deshacer el pago de ${pesos(p.monto)} a ${p.nombre}? Se anula también en Finanzas.`)) return
    await pedir('POST', `/nomina/pagos/${p.id}/anular`).then(todo).catch(e => alert(e.message))
  }

  return (
    <>
      {desdeCache && en && <p className="aviso">Sin señal: datos de {hace(en)}</p>}
      <section className="tarjeta periodo">
        <div><small>Por pagar ya</small><strong className={datos.total_pendiente > 0 ? 'negativo' : ''}>{pesosCorto(datos.total_pendiente)}</strong></div>
        {esAdmin && <div><small>Próximos 7 días</small><strong>{pesosCorto(datos.proximos_7_dias)}</strong></div>}
        <div><small>Personas</small><strong>{datos.lista.length}</strong></div>
      </section>
      {!esAdmin && <p className="tenue">Aquí ves a quienes se les paga por turno. Lo que pagues sale de la caja de hoy.</p>}
      {datos.lista.length === 0 && (
        <div className="vacio"><Wallet size={36} /><p>{esAdmin ? 'Agrega al personal en la pestaña Equipo con su forma de pago.' : 'No hay personal pagado por turno.'}</p></div>
      )}
      {datos.lista.map(x => {
        const [txt, clase] = estadoTexto(x)
        return (
          <section key={`${x.empleado_id}-${x.negocio_id}`} className={`tarjeta nomina ${x.estado}`}>
            <div className="fila-titulo">
              <div className="crece">
                <strong><span className="punto" style={{ background: x.color }} /> {x.nombre}</strong>
                <small className="tenue">
                  {x.cargo ? `${x.cargo} · ` : ''}{FORMAS_PAGO[x.forma_pago]}
                  {x.forma_pago === 'por_turno' ? ` · ${pesosCorto(x.valor_pago)} c/u` : ''}
                  {x.negocio_id !== negocioId ? ` · ${x.negocio}` : ''}
                </small>
              </div>
              <strong className="nomina-monto">{x.monto > 0 ? pesos(x.monto) : ''}</strong>
            </div>
            <div className="proveedor-estado">
              <span className={`etiqueta ${clase}`}>{txt}</span>
              {x.forma_pago !== 'por_turno' && <span className="etiqueta">{fechaCorta(x.desde)} – {fechaCorta(x.hasta)}</span>}
              {x.forma_pago === 'por_turno' && x.turnos > 0 && <span className="etiqueta">{x.fechas.map(f => fechaCorta(f)).join(', ')}</span>}
            </div>
            {x.monto > 0 && (esAdmin || x.forma_pago === 'por_turno') && (
              <button className={`boton ${['vencido', 'hoy', 'pendiente'].includes(x.estado) ? 'primario' : ''} crece`} onClick={() => setPagando(x)}>
                Pagar {pesosCorto(x.monto)}
              </button>
            )}
          </section>
        )
      })}

      {pagos?.length > 0 && (
        <section className="tarjeta">
          <h3>Pagos recientes</h3>
          {pagos.map(p => (
            <div key={p.id} className={`fila-pago ${p.anulado ? 'anulado-suave' : ''}`}>
              <span className="punto" style={{ background: p.color }} />
              <div className="crece">
                <span>{p.nombre}</span>
                <small className="tenue">
                  {fechaCorta(p.fecha_pago)} · {p.medio || '—'}
                  {p.turnos ? ` · ${p.turnos} turno${p.turnos === 1 ? '' : 's'}` : p.periodo_desde ? ` · ${fechaCorta(p.periodo_desde)}–${fechaCorta(p.periodo_hasta)}` : ''}
                  {p.anulado ? ' · anulado' : ''}
                </small>
              </div>
              <strong>{pesosCorto(p.monto)}</strong>
              {esAdmin && !p.anulado && <button className="icono" onClick={() => anular(p)} aria-label="Deshacer pago"><Undo2 size={16} /></button>}
            </div>
          ))}
        </section>
      )}
      {pagando && <PagarNomina item={pagando} esAdmin={esAdmin} alCerrar={() => setPagando(null)}
        alGuardar={() => { setPagando(null); todo() }} />}
    </>
  )
}

// ---------- equipo (solo Yoni) ----------
function Equipo({ negocioId }) {
  const { datos, recargar, desdeCache, en } = useDatos('/empleados?inactivos=1')
  const [editando, setEditando] = useState(null)
  const [verRetirados, setVerRetirados] = useState(false)
  if (!datos) return <p className="tenue">Cargando…</p>
  const delNegocio = datos.filter(e => e.negocio_id === negocioId)
  const activos = delNegocio.filter(e => e.activo)
  const retirados = delNegocio.filter(e => !e.activo)

  const tarjeta = e => (
    <button key={e.id} className={`tarjeta empleado ${e.activo ? '' : 'anulado-suave'}`} onClick={() => setEditando(e)}>
      <span className="avatar grande" style={{ '--color': e.color }}>{e.nombre.split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()}</span>
      <div className="crece">
        <strong>{e.nombre}</strong>
        <small className="tenue">{[e.cargo, `${FORMAS_PAGO[e.forma_pago]} ${pesosCorto(e.valor_pago)}`].filter(Boolean).join(' · ')}</small>
        <small className="tenue">{e.horario_fijo && e.horarios.length ? resumenHorario(e.horarios) : 'Turnos según la necesidad'}</small>
      </div>
      <ChevronRight size={18} className="tenue" />
    </button>
  )

  return (
    <>
      {desdeCache && en && <p className="aviso">Sin señal: datos de {hace(en)}</p>}
      {activos.length === 0 && (
        <div className="vacio"><Users size={36} /><p>Agrega a cada persona con su forma de pago y, si tiene, su horario fijo: así la semana se llena sola.</p></div>
      )}
      {activos.map(tarjeta)}
      {retirados.length > 0 && (
        <button className="boton chico" onClick={() => setVerRetirados(v => !v)}>{verRetirados ? 'Ocultar' : 'Ver'} quienes ya no trabajan ({retirados.length})</button>
      )}
      {verRetirados && retirados.map(tarjeta)}
      <div className="fab-grupo">
        <button className="fab" onClick={() => setEditando({ nuevo: true })} aria-label="Nueva persona"><Plus /></button>
      </div>
      {editando && <EditarEmpleado empleado={editando} negocioId={negocioId} alCerrar={() => setEditando(null)}
        alGuardar={() => { setEditando(null); recargar() }} />}
    </>
  )
}
