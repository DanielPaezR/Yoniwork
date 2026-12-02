import { useState } from 'react'
import { X } from 'lucide-react'
import { escribir } from '../servicios/api'
import { aNumero, conPuntos, pesos } from '../utils/formato'

const SUGERENCIAS = ['Hielo', 'Gas', 'Domicilio', 'Verdura', 'Limpieza', 'Adelanto empleado']

// Plata que sale de la caja durante el día (se descuenta del efectivo
// esperado y al cierre queda como gasto en Finanzas).
export default function GastoCaja({ negocioId, alCerrar, alGuardar }) {
  const [monto, setMonto] = useState(0)
  const [descripcion, setDescripcion] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function guardar() {
    setError('')
    if (!(monto > 0)) return setError('Escribe el monto')
    if (!descripcion.trim()) return setError('Escribe en qué se gastó')
    setEnviando(true)
    try {
      await escribir('/caja/gastos', { negocio_id: negocioId, monto, descripcion: descripcion.trim() },
        { descripcion: `Gasto de caja ${pesos(monto)} · ${descripcion.trim()}` })
      alGuardar()
      alCerrar()
    } catch (e) {
      setError(e.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>Gasto de caja</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="monto-grande egreso">
          <span>$</span>
          <input autoFocus inputMode="numeric" placeholder="0" value={conPuntos(monto)}
            style={{ width: `${Math.max(1, conPuntos(monto).length) + 0.5}ch` }}
            onChange={e => setMonto(aNumero(e.target.value))} />
        </div>
        <input className="campo" placeholder="¿En qué se gastó?" value={descripcion} maxLength={200}
          onChange={e => setDescripcion(e.target.value)} />
        <div className="chips">
          {SUGERENCIAS.map(s => <button key={s} className="chip" onClick={() => setDescripcion(s)}>{s}</button>)}
        </div>
        {error && <p className="error">{error}</p>}
        <button className="boton primario grande" onClick={guardar} disabled={enviando}>Guardar {monto ? pesos(monto) : ''}</button>
      </div>
    </div>
  )
}
