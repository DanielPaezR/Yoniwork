import { useEffect, useRef, useState } from 'react'
import { X, ArrowDownLeft, ArrowUpRight, ArrowLeftRight } from 'lucide-react'
import { useDatos, escribir } from '../servicios/api'
import { aNumero, conPuntos, pesos } from '../utils/formato'

const TIPOS = [
  { id: 'ingreso', nombre: 'Ingreso', icono: ArrowDownLeft },
  { id: 'egreso', nombre: 'Gasto', icono: ArrowUpRight },
  { id: 'traslado', nombre: 'Traslado', icono: ArrowLeftRight },
]
const RAPIDOS = [10000, 50000, 100000, 500000]

const recordar = (clave, valor) => { try { localStorage.setItem('ultimo_' + clave, JSON.stringify(valor)) } catch {} }
const recordado = clave => { try { return JSON.parse(localStorage.getItem('ultimo_' + clave)) } catch { return null } }

// Registro en pocos toques: monto, cuenta, negocio, categoría y listo.
// Recuerda la última cuenta y el último negocio usados.
export default function NuevoMovimiento({ tipoInicial = 'egreso', montoInicial = 0, negocioInicial, descripcionInicial = '', alCerrar, alGuardar }) {
  const { datos: cuentas } = useDatos('/cuentas')
  const { datos: negocios } = useDatos('/negocios')
  const { datos: categorias } = useDatos('/categorias')

  const [tipo, setTipo] = useState(tipoInicial)
  const [monto, setMonto] = useState(montoInicial)
  const [cuentaId, setCuentaId] = useState(recordado('cuenta'))
  const [destinoId, setDestinoId] = useState(null)
  const [negocioId, setNegocioId] = useState(negocioInicial !== undefined ? negocioInicial : (recordado('negocio') ?? null))
  const [categoriaId, setCategoriaId] = useState(null)
  const [descripcion, setDescripcion] = useState(descripcionInicial)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const montoRef = useRef(null)

  useEffect(() => { montoRef.current?.focus() }, [])
  useEffect(() => { setCategoriaId(null) }, [tipo])
  useEffect(() => {
    if (cuentas?.length && !cuentas.some(c => c.id === cuentaId)) setCuentaId(cuentas[0].id)
  }, [cuentas, cuentaId])

  const cats = (categorias || []).filter(c => c.tipo === tipo)

  async function guardar() {
    setError('')
    if (!(monto > 0)) return setError('Escribe el monto')
    if (!cuentaId) return setError('Elige la cuenta')
    if (tipo === 'traslado' && !destinoId) return setError('Elige a qué cuenta pasa la plata')
    if (tipo !== 'traslado' && !categoriaId) return setError('Elige la categoría')

    const cuerpo = {
      tipo, monto, cuenta_id: cuentaId,
      cuenta_destino_id: tipo === 'traslado' ? destinoId : null,
      negocio_id: tipo === 'traslado' ? null : negocioId,
      categoria_id: tipo === 'traslado' ? null : categoriaId,
      descripcion: descripcion.trim() || null,
      fecha: new Date().toISOString(),
    }
    const nombreCat = cats.find(c => c.id === categoriaId)?.nombre
    setGuardando(true)
    try {
      const r = await escribir('/finanzas/movimientos', cuerpo, {
        descripcion: `${TIPOS.find(t => t.id === tipo).nombre} ${pesos(monto)}${nombreCat ? ' · ' + nombreCat : ''}`,
      })
      recordar('cuenta', cuentaId)
      recordar('negocio', negocioId)
      alGuardar?.(r)
      alCerrar()
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>Nuevo movimiento</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>

        <div className="segmentos">
          {TIPOS.map(t => (
            <button key={t.id} className={`segmento ${t.id} ${tipo === t.id ? 'activo' : ''}`} onClick={() => setTipo(t.id)}>
              <t.icono size={16} /> {t.nombre}
            </button>
          ))}
        </div>

        <div className={`monto-grande ${tipo}`}>
          <span>$</span>
          <input
            ref={montoRef}
            inputMode="numeric"
            placeholder="0"
            value={conPuntos(monto)}
            style={{ width: `${Math.max(1, conPuntos(monto).length) + 0.5}ch` }}
            onChange={e => setMonto(aNumero(e.target.value))}
          />
        </div>
        <div className="chips">
          {RAPIDOS.map(v => (
            <button key={v} className="chip" onClick={() => setMonto(m => m + v)}>+{conPuntos(v)}</button>
          ))}
          {monto > 0 && <button className="chip" onClick={() => setMonto(0)}>Borrar</button>}
        </div>

        <h3>{tipo === 'ingreso' ? 'Entra a' : tipo === 'egreso' ? 'Sale de' : 'Sale de'}</h3>
        <div className="chips">
          {(cuentas || []).map(c => (
            <button key={c.id} className={`chip cuenta ${cuentaId === c.id ? 'activo' : ''}`}
              style={{ '--color': c.color }} onClick={() => { setCuentaId(c.id); if (c.negocio_id) setNegocioId(c.negocio_id) }}>{c.nombre}</button>
          ))}
        </div>

        {tipo === 'traslado' ? (
          <>
            <h3>Pasa a</h3>
            <div className="chips">
              {(cuentas || []).filter(c => c.id !== cuentaId).map(c => (
                <button key={c.id} className={`chip cuenta ${destinoId === c.id ? 'activo' : ''}`}
                  style={{ '--color': c.color }} onClick={() => setDestinoId(c.id)}>{c.nombre}</button>
              ))}
            </div>
          </>
        ) : (
          <>
            <h3>Negocio</h3>
            <div className="chips">
              {(negocios || []).map(n => (
                <button key={n.id} className={`chip cuenta ${negocioId === n.id ? 'activo' : ''}`}
                  style={{ '--color': n.color }} onClick={() => setNegocioId(n.id)}>{n.nombre}</button>
              ))}
              <button className={`chip ${negocioId === null ? 'activo' : ''}`} onClick={() => setNegocioId(null)}>General</button>
            </div>

            <h3>Categoría</h3>
            <div className="chips">
              {cats.map(c => (
                <button key={c.id} className={`chip ${categoriaId === c.id ? 'activo' : ''}`} onClick={() => setCategoriaId(c.id)}>{c.nombre}</button>
              ))}
            </div>
          </>
        )}

        <input className="campo" placeholder="Nota (opcional): ej. pago carnes Don Pedro"
          value={descripcion} onChange={e => setDescripcion(e.target.value)} maxLength={200} />

        {error && <p className="error">{error}</p>}
        <button className={`boton grande ${tipo === 'ingreso' ? 'exito' : 'primario'}`} onClick={guardar} disabled={guardando}>
          {guardando ? 'Guardando…' : `Guardar ${monto ? pesos(monto) : ''}`}
        </button>
      </div>
    </div>
  )
}
