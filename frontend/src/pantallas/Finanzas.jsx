import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Clock, TrendingUp, TrendingDown, HandCoins, ChevronDown, ChartColumn } from 'lucide-react'
import { Link } from 'react-router-dom'
import Cabecera from '../componentes/Cabecera'
import SelectorNegocio, { useNegocio } from '../componentes/SelectorNegocio'
import NuevoMovimiento from '../componentes/NuevoMovimiento'
import { DetalleTurno } from '../componentes/CierresCaja'
import { Hoja } from '../componentes/InventarioHojas'
import { useDatos, usePendientes, pedir } from '../servicios/api'
import { pesos, pesosCorto, hoy, sumarDias, fechaHora, hace, diaDe } from '../utils/formato'

function rangoDe(periodo) {
  const h = hoy()
  if (periodo === 'hoy') return { desde: h, hasta: h }
  if (periodo === 'semana') {
    const dia = new Date(h + 'T12:00:00Z').getUTCDay() || 7 // lunes = 1
    return { desde: sumarDias(h, 1 - dia), hasta: h }
  }
  if (periodo === 'mes_pasado') {
    const primero = h.slice(0, 8) + '01'
    const fin = sumarDias(primero, -1)
    return { desde: fin.slice(0, 8) + '01', hasta: fin }
  }
  return { desde: h.slice(0, 8) + '01', hasta: h }
}

const PERIODOS = [['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes'], ['mes_pasado', 'Mes pasado']]
const ICONO_TIPO = { ingreso: ArrowDownLeft, egreso: ArrowUpRight, traslado: ArrowLeftRight }

export default function Finanzas() {
  const [periodo, setPeriodo] = useState('mes')
  const sel = useNegocio({ conTodos: true })
  const [general, setGeneral] = useState(false) // lo que no es de ningún negocio
  const negocio = general ? 'general' : sel.id || ''
  const negocios = sel.negocios
  const [cuenta, setCuenta] = useState(null) // tocar un saldo muestra solo sus movimientos
  const [nuevo, setNuevo] = useState(null)
  const [detalle, setDetalle] = useState(null)
  const [editar, setEditar] = useState(null)
  const [cierre, setCierre] = useState(null)
  const { desde, hasta } = rangoDe(periodo)
  const q = `desde=${desde}&hasta=${hasta}${negocio ? '&negocio_id=' + negocio : ''}`

  const resumen = useDatos(`/finanzas/resumen?${q}`)
  const movs = useDatos(`/finanzas/movimientos?${q}${cuenta ? '&cuenta_id=' + cuenta : ''}&limite=400`)
  const { datos: cuentas } = useDatos('/cuentas')
  const { datos: categorias } = useDatos('/categorias')
  const pendientes = usePendientes().filter(p => p.ruta === '/finanzas/movimientos')

  const nombre = useMemo(() => ({
    cuenta: id => cuentas?.find(c => c.id === id)?.nombre || '',
    negocio: id => negocios?.find(n => n.id === id)?.nombre || 'General',
    categoria: id => categorias?.find(c => c.id === id)?.nombre || '',
  }), [cuentas, negocios, categorias])

  const r = resumen.datos
  const recargar = () => { resumen.recargar(); movs.recargar() }

  async function anular(m) {
    setDetalle(null)
    await pedir('PATCH', `/finanzas/movimientos/${m.id}/anular`).catch(e => alert(e.message))
    recargar()
  }

  return (
    <>
      <Cabecera titulo="Finanzas" ayuda="finanzas" />

      {resumen.desdeCache && resumen.en && <p className="aviso">Sin señal: mostrando datos de {hace(resumen.en)}</p>}

      {/* Saldos */}
      <section className="saldos">
        <div className="saldo total">
          <small>Disponible</small>
          <strong>{r ? pesos(r.total_disponible) : '—'}</strong>
        </div>
        {r?.saldos.map(s => (
          <button key={s.id} className={`saldo ${cuenta === s.id ? 'activo' : ''}`} style={{ '--color': s.color }} onClick={() => { setCuenta(cuenta === s.id ? null : s.id) }}>
            <small>{s.nombre}</small>
            <strong className={s.saldo < 0 ? 'negativo' : ''}>{pesosCorto(s.saldo)}</strong>
          </button>
        ))}
      </section>

      {/* Filtros */}
      <div className="chips desplazable">
        {PERIODOS.map(([id, txt]) => (
          <button key={id} className={`chip ${periodo === id ? 'activo' : ''}`} onClick={() => setPeriodo(id)}>{txt}</button>
        ))}
      </div>
      <SelectorNegocio de={sel} antes={() => setGeneral(false)} extra={{ nombre: 'General', activo: general, alTocar: () => setGeneral(true) }} />

      {r && (
        <>
          {/* Periodo */}
          <section className="tarjeta periodo">
            <div>
              <small>Entró</small>
              <strong className="positivo">{pesosCorto(r.periodo.ingresos)}</strong>
              <Variacion valor={r.datos.variacion_ingresos} buenoSiSube />
            </div>
            <div>
              <small>Salió</small>
              <strong className="negativo">{pesosCorto(r.periodo.egresos)}</strong>
              <Variacion valor={r.datos.variacion_egresos} />
            </div>
            <div>
              <small>Quedó</small>
              <strong className={r.periodo.neto < 0 ? 'negativo' : ''}>{pesosCorto(r.periodo.neto)}</strong>
              {r.datos.margen !== null && <em className="tenue">{r.datos.margen}% de lo que entró</em>}
            </div>
          </section>

          <Link to="/estadisticas?ver=ganancia" className="chip enlace-estadisticas"><ChartColumn size={15} /> Ver en qué se va la plata</Link>
        </>
      )}

      <section className="tarjeta">
        <h3>{cuenta ? `Movimientos de ${nombre.cuenta(cuenta)}` : 'Movimientos'}</h3>
        {cuenta && <button className="chip" onClick={() => setCuenta(null)}>Ver de todas las cuentas</button>}
        {pendientes.map(p => <Fila key={p.id} m={p.cuerpo} nombre={nombre} pendiente />)}
        {movs.datos?.length === 0 && pendientes.length === 0 && <p className="tenue">No hay movimientos en este periodo.</p>}
        {agrupar(movs.datos || []).map(g => (g.cierre
          ? <Cierre key={`c${g.cierre}`} g={g} nombre={nombre} alVer={() => setCierre(g.cierre)} alTocar={setDetalle} />
          : <Fila key={g.id} m={g} nombre={nombre} alTocar={setDetalle} />))}
      </section>

      <div className="fin-anotar">
        <button className="boton primario" onClick={() => setNuevo('egreso')}><ArrowUpRight size={18} /> Gasto</button>
        <button className="boton exito" onClick={() => setNuevo('ingreso')}><ArrowDownLeft size={18} /> Ingreso</button>
        <button className="boton" onClick={() => setNuevo('traslado')}><ArrowLeftRight size={18} /> Traslado</button>
      </div>
      {nuevo && <NuevoMovimiento tipoInicial={nuevo} alCerrar={() => setNuevo(null)} alGuardar={recargar} />}
      {editar && <NuevoMovimiento movimiento={editar} alCerrar={() => setEditar(null)} alGuardar={recargar} />}
      {cierre && <DetalleTurno id={cierre} alCerrar={() => setCierre(null)} alCambiar={recargar} />}
      {detalle && <Detalle m={detalle} nombre={nombre} alCerrar={() => setDetalle(null)} alAnular={() => anular(detalle)} alCorregir={() => { setEditar(detalle); setDetalle(null) }} />}
    </>
  )
}

// Lo que dejó un cierre de caja sale en una sola fila; al tocarla se abre.
function agrupar(lista) {
  const cierres = new Map(), salida = []
  for (const m of lista) {
    if (!m.turno_caja_id) { salida.push(m); continue }
    if (!cierres.has(m.turno_caja_id)) {
      const g = { cierre: m.turno_caja_id, negocio_id: m.negocio_id, abierto_en: m.turno_abierto_en || m.fecha, movs: [], entro: 0, salio: 0 }
      cierres.set(m.turno_caja_id, g)
      salida.push(g)
    }
    const g = cierres.get(m.turno_caja_id)
    g.movs.push(m)
    if (!m.anulado) m.tipo === 'egreso' ? (g.salio += m.monto) : (g.entro += m.monto)
  }
  return salida
}

function Cierre({ g, nombre, alVer, alTocar }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button className="movimiento" onClick={() => setAbierto(a => !a)} aria-expanded={abierto}>
        <span className="icono-mov cierre"><HandCoins size={16} /></span>
        <div className="crece">
          <strong>Cierre {nombre.negocio(g.negocio_id)}</strong>
          <small>{diaDe(g.abierto_en)}{g.salio > 0 ? ` · entró ${pesosCorto(g.entro)}, salió ${pesosCorto(g.salio)}` : ''} <ChevronDown size={12} className={abierto ? 'girado' : ''} /></small>
        </div>
        <span className={g.entro >= g.salio ? 'positivo' : 'negativo'}>{g.entro >= g.salio ? '+' : '−'}{pesos(Math.abs(g.entro - g.salio))}</span>
      </button>
      {abierto && (
        <div className="cierre-abierto">
          {g.movs.map(m => <Fila key={m.id} m={m} nombre={nombre} alTocar={alTocar} />)}
          <button className="chip" onClick={alVer}>Ver el cierre completo</button>
        </div>
      )}
    </>
  )
}

function Fila({ m, nombre, pendiente = false, alTocar }) {
  const Icono = ICONO_TIPO[m.tipo]
  return (
    <button className={`movimiento ${m.anulado ? 'anulado' : ''} ${pendiente ? 'pendiente-envio' : ''}`} disabled={pendiente} onClick={() => alTocar(m)}>
      <span className={`icono-mov ${m.tipo}`}><Icono size={16} /></span>
      <div className="crece">
        <strong>{m.descripcion || nombre.categoria(m.categoria_id) || 'Traslado'}</strong>
        <small>{pendiente ? <><Clock size={11} /> Por enviar</> : fechaHora(m.fecha)} · {m.tipo === 'traslado'
          ? `${nombre.cuenta(m.cuenta_id)} → ${nombre.cuenta(m.cuenta_destino_id)}` : `${nombre.cuenta(m.cuenta_id)} · ${nombre.negocio(m.negocio_id)}`}</small>
      </div>
      <span className={m.tipo === 'ingreso' ? 'positivo' : m.tipo === 'egreso' ? 'negativo' : ''}>
        {m.tipo === 'egreso' ? '−' : m.tipo === 'ingreso' ? '+' : ''}{pesos(m.monto)}
      </span>
    </button>
  )
}

function Detalle({ m, nombre, alCerrar, alAnular, alCorregir }) {
  const origen = m.turno_caja_id ? 'Viene de un cierre de caja' : m.pedido_proveedor_id ? 'Viene de un pedido a proveedor' : m.pago_empleado_id ? 'Viene de un pago de personal' : m.de_compras ? 'Viene de lo que se trajo y se pagó' : m.de_cliente ? 'Viene de un abono de cliente' : null
  return (
    <Hoja titulo={{ ingreso: 'Ingreso', egreso: 'Gasto', traslado: 'Traslado' }[m.tipo]} alCerrar={alCerrar}>
      <div className="total-cobro"><strong>{pesos(m.monto)}</strong><small>{m.descripcion || nombre.categoria(m.categoria_id)}</small></div>
      <div className="cuadre">
        <div><span>Cuándo</span><span>{fechaHora(m.fecha)}</span></div>
        {m.tipo !== 'traslado' && <div><span>{m.tipo === 'egreso' ? 'En qué' : 'De qué'}</span><span>{nombre.categoria(m.categoria_id)}</span></div>}
        <div><span>Cuenta</span><span>{nombre.cuenta(m.cuenta_id)}{m.cuenta_destino_id ? ` → ${nombre.cuenta(m.cuenta_destino_id)}` : ''}</span></div>
        {m.tipo !== 'traslado' && <div><span>Negocio</span><span>{nombre.negocio(m.negocio_id)}</span></div>}
        {m.usuario && <div><span>Lo anotó</span><span>{m.usuario}</span></div>}
      </div>
      {origen && <p className="tenue">{origen}.</p>}
      {m.anulado && <p className="aviso">Anulado: no cuenta en los saldos.</p>}
      {!origen && !m.anulado && <button className="boton primario grande" onClick={alCorregir}>Corregir</button>}
      <button className={`boton grande ${m.anulado ? '' : 'peligro'}`} onClick={alAnular}>{m.anulado ? 'Restaurar' : 'Anular'}</button>
    </Hoja>
  )
}

function Variacion({ valor, buenoSiSube = false }) {
  if (valor === null || valor === undefined || Math.abs(valor) > 500) return null
  const sube = valor > 0
  const bueno = buenoSiSube ? sube : !sube
  const Icono = sube ? TrendingUp : TrendingDown
  return <em className={bueno ? 'positivo' : 'negativo'}><Icono size={12} /> {Math.abs(valor)}% vs. antes</em>
}
