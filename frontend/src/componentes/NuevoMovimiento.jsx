import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { X, ArrowDownLeft, ArrowUpRight, ArrowLeftRight } from 'lucide-react'
import { useDatos, escribir, pedir } from '../servicios/api'
import { PagarPedido } from './InventarioHojas'
import { aNumero, conPuntos, pesos, pesosCorto, hoy, sumarDias } from '../utils/formato'

const TIPOS = [
  { id: 'egreso', nombre: 'Gasto', icono: ArrowUpRight },
  { id: 'ingreso', nombre: 'Ingreso', icono: ArrowDownLeft },
  { id: 'traslado', nombre: 'Traslado', icono: ArrowLeftRight },
]
// Estas las escribe solo el cierre de caja: a mano se contarían dos veces.
const DEL_CIERRE = ['Ventas del día', 'Sobrante de caja', 'Faltante de caja', 'Gastos de caja', 'Propinas del equipo', 'Abonos de clientes']

const recordar = (clave, valor) => { try { localStorage.setItem('ultimo_' + clave, JSON.stringify(valor)) } catch {} }
const recordado = clave => { try { return JSON.parse(localStorage.getItem('ultimo_' + clave)) } catch { return null } }

// Gasto, ingreso o traslado en pocos toques: monto, en qué y de dónde. Un
// gasto también puede salir de una caja abierta: se descuenta de su cierre.
// Recuerda la última cuenta y negocio, y pone primero las categorías más usadas.
// movimiento = uno ya anotado, para corregirlo. cajaInicial = id del negocio.
export default function NuevoMovimiento({ tipoInicial = 'egreso', montoInicial = 0, negocioInicial, descripcionInicial = '', cajaInicial = null, movimiento = null, alCerrar, alGuardar }) {
  const { datos: cuentas } = useDatos('/cuentas')
  const { datos: negocios } = useDatos('/negocios')
  const { datos: categorias } = useDatos('/categorias')
  const { datos: inicio } = useDatos('/inicio')
  const { datos: porPagar } = useDatos('/pedidos/por-pagar')
  const m = movimiento
  const diaMov = m && new Date(m.fecha).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })

  const [tipo, setTipo] = useState(m?.tipo || tipoInicial)
  const [monto, setMonto] = useState(m?.monto || montoInicial)
  const [cuentaId, setCuentaId] = useState(m?.cuenta_id || recordado('cuenta'))
  const [cajaId, setCajaId] = useState(cajaInicial) // sale de la caja de ese negocio
  const [destinoId, setDestinoId] = useState(m?.cuenta_destino_id || null)
  const [negocioId, setNegocioId] = useState(m ? m.negocio_id : negocioInicial !== undefined ? negocioInicial : (recordado('negocio') ?? null))
  const [categoriaId, setCategoriaId] = useState(m?.categoria_id || null)
  const [descripcion, setDescripcion] = useState(m?.descripcion || descripcionInicial)
  const [dia, setDia] = useState(diaMov || hoy())
  const [pagar, setPagar] = useState(null)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const montoRef = useRef(null)

  useEffect(() => { if (!m) montoRef.current?.focus() }, [])
  useEffect(() => {
    if (cuentas?.length && !cuentas.some(c => c.id === cuentaId)) setCuentaId(cuentas[0].id)
  }, [cuentas, cuentaId])

  const cambiarTipo = t => { setTipo(t); setCategoriaId(null); setError(''); if (t !== 'egreso') setCajaId(null) }
  const usos = recordado('categorias') || {}
  const cats = (categorias || []).filter(c => c.tipo === tipo && (!DEL_CIERRE.includes(c.nombre) || c.id === m?.categoria_id))
    .sort((a, b) => (usos[b.id] || 0) - (usos[a.id] || 0))
  const cat = cats.find(c => c.id === categoriaId)
  const cajas = tipo === 'egreso' && !m ? (negocios || []).filter(n => n.id === cajaInicial || inicio?.negocios.some(x => x.id === n.id && x.caja.estado === 'abierta')) : []
  // Lo que ya está anotado como deuda se paga desde ahí, para que no quede debiendo.
  const deudas = !m && cat?.nombre === 'Proveedores' ? (porPagar || []) : []

  async function guardar() {
    setError('')
    if (!(monto > 0)) return setError('Escribe el monto')
    if (tipo !== 'traslado' && !categoriaId) return setError(tipo === 'egreso' ? 'Elige en qué se gastó' : 'Elige de qué es')
    if (!cajaId && !cuentaId) return setError('Elige la cuenta')
    if (tipo === 'traslado' && !destinoId) return setError('Elige a qué cuenta pasa la plata')

    const nota = descripcion.trim()
    const cuerpo = {
      tipo, monto, cuenta_id: cuentaId,
      cuenta_destino_id: tipo === 'traslado' ? destinoId : null,
      negocio_id: tipo === 'traslado' ? null : negocioId,
      categoria_id: tipo === 'traslado' ? null : categoriaId,
      descripcion: nota || null,
      fecha: m && dia === diaMov ? m.fecha : dia === hoy() ? new Date().toISOString() : `${dia}T12:00:00-05:00`,
    }
    setGuardando(true)
    try {
      let r
      if (m) r = await pedir('PATCH', `/finanzas/movimientos/${m.id}`, cuerpo)
      else if (cajaId) {
        r = await escribir('/caja/gastos', { negocio_id: cajaId, monto, descripcion: nota || cat.nombre, categoria_id: categoriaId },
          { descripcion: `Gasto de caja ${pesos(monto)} · ${nota || cat.nombre}` })
      } else {
        r = await escribir('/finanzas/movimientos', cuerpo, {
          descripcion: `${TIPOS.find(t => t.id === tipo).nombre} ${pesos(monto)}${cat ? ' · ' + cat.nombre : ''}`,
        })
        recordar('cuenta', cuentaId)
        recordar('negocio', negocioId)
      }
      if (categoriaId && !m) recordar('categorias', { ...usos, [categoriaId]: (usos[categoriaId] || 0) + 1 })
      alGuardar?.(r)
      alCerrar()
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }

  if (pagar) return <PagarPedido pedido={pagar} negocioId={pagar.negocio_id} esAdmin alCerrar={() => setPagar(null)} alGuardar={() => { alGuardar?.(); alCerrar() }} />

  const chipCuenta = (c, activa, alTocar) => (
    <button key={c.id} className={`chip cuenta ${activa ? 'activo' : ''}`} style={{ '--color': c.color }} onClick={alTocar}>{c.nombre}</button>
  )
  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta nuevo-mov" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>{m ? 'Corregir' : 'Anotar plata'}</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>

        <div className="segmentos">
          {TIPOS.map(t => (
            <button key={t.id} className={`segmento ${t.id} ${tipo === t.id ? 'activo' : ''}`} onClick={() => cambiarTipo(t.id)}>
              <t.icono size={16} /> {t.nombre}
            </button>
          ))}
        </div>

        <div className={`monto-grande ${tipo}`}>
          <span>$</span>
          <input ref={montoRef} inputMode="numeric" placeholder="0" aria-label="Monto" value={conPuntos(monto)}
            style={{ width: `${Math.max(1, conPuntos(monto).length) + 0.5}ch` }}
            onChange={e => setMonto(aNumero(e.target.value))} />
        </div>

        {tipo !== 'traslado' && (
          <>
            <h3>{tipo === 'egreso' ? '¿En qué?' : '¿De qué?'}</h3>
            <div className="chips">
              {cats.map(c => (
                <button key={c.id} className={`chip ${categoriaId === c.id ? 'activo' : ''}`} onClick={() => setCategoriaId(c.id)}>{c.nombre}</button>
              ))}
            </div>
            {deudas.length > 0 && (
              <div className="mov-deudas">
                <small>¿Es uno de estos? Tócalo y queda pagado.</small>
                {deudas.slice(0, 4).map(p => (
                  <button key={p.id} className="fila-negocio" onClick={() => setPagar(p)}>
                    <span className="punto" style={{ background: p.color }} /><span className="crece">{p.proveedor}</span><strong>{pesosCorto(p.total)} ›</strong>
                  </button>
                ))}
              </div>
            )}
            {!m && cat?.nombre === 'Nómina' && <Link to="/personal?ver=nomina" className="mov-deudas enlace" onClick={alCerrar}><small>Para que quede pagado en Personal, págalo desde allá ›</small></Link>}
          </>
        )}

        <h3>{tipo === 'ingreso' ? '¿A dónde entró?' : '¿De dónde salió?'}</h3>
        <div className="chips">
          {cajas.map(n => chipCuenta({ id: `caja${n.id}`, color: n.color, nombre: `Caja ${n.nombre}` }, cajaId === n.id, () => setCajaId(n.id)))}
          {(cuentas || []).map(c => chipCuenta(c, !cajaId && cuentaId === c.id, () => { setCajaId(null); setCuentaId(c.id); if (c.negocio_id) setNegocioId(c.negocio_id) }))}
        </div>
        {cajaId && <small className="tenue">Se descuenta de la caja de hoy.</small>}

        {tipo === 'traslado' && (
          <>
            <h3>¿A dónde pasó?</h3>
            <div className="chips">{(cuentas || []).filter(c => c.id !== cuentaId).map(c => chipCuenta(c, destinoId === c.id, () => setDestinoId(c.id)))}</div>
          </>
        )}

        {tipo !== 'traslado' && !cajaId && (
          <>
            <h3>¿De cuál negocio?</h3>
            <div className="chips">
              {(negocios || []).map(n => chipCuenta(n, negocioId === n.id, () => setNegocioId(n.id)))}
              <button className={`chip ${negocioId === null ? 'activo' : ''}`} onClick={() => setNegocioId(null)}>General</button>
            </div>
          </>
        )}

        {!cajaId && (
          <div className="chips mov-dia">
            <button className={`chip ${dia === hoy() ? 'activo' : ''}`} onClick={() => setDia(hoy())}>Hoy</button>
            <button className={`chip ${dia === sumarDias(hoy(), -1) ? 'activo' : ''}`} onClick={() => setDia(sumarDias(hoy(), -1))}>Ayer</button>
            <input type="date" className="campo" aria-label="Otro día" max={hoy()} value={dia} onChange={e => e.target.value && setDia(e.target.value)} />
          </div>
        )}
        <input className="campo" placeholder="Nota (opcional)" value={descripcion} onChange={e => setDescripcion(e.target.value)} maxLength={200} />

        <div className="mov-pie">
          {error && <p className="error">{error}</p>}
          <button className={`boton grande ${tipo === 'ingreso' ? 'exito' : 'primario'}`} onClick={guardar} disabled={guardando}>
            {guardando ? 'Guardando…' : `Guardar ${monto ? pesos(monto) : ''}`}
          </button>
        </div>
      </div>
    </div>
  )
}
