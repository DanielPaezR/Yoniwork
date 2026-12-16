// Hoja para pedir un plato con su presentación, lo que se le quita, las
// adiciones, notas y cantidad. La usan el mesero (en la cuenta) y el cliente
// (en el menú QR).
import { useMemo, useState } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import { armar, ingredientesDe, presentacionDe } from '../servicios/platos'
import { pesos } from '../utils/formato'

const NOTAS_RAPIDAS = ['Para llevar', 'Sin sal', 'Poco picante', 'Bien asado', 'Término medio', 'Aparte la salsa']

// inicial = { presentacion_id, sin, extras, notas, cantidad } (al editar)
export default function ElegirPlato({ plato, inicial = {}, publico = false, textoBoton = 'Agregar', alAgregar, alQuitar, alCerrar }) {
  const [presId, setPresId] = useState(inicial.presentacion_id || presentacionDe(plato)?.id || null)
  const [sin, setSin] = useState(inicial.sin || [])
  const [extras, setExtras] = useState(inicial.extras || [])
  const [notas, setNotas] = useState(inicial.notas || '')
  const [cantidad, setCantidad] = useState(inicial.cantidad || 1)
  const linea = useMemo(() => armar(plato, { presentacion_id: presId, sin, extras }), [plato, presId, sin, extras])
  const aplican = ingredientesDe(plato, presId)
  const quitables = aplican.filter(g => g.tipo === 'quitar')
  const adiciones = aplican.filter(g => g.tipo === 'extra')
  const alterna = (lista, set, id) => set(lista.includes(id) ? lista.filter(x => x !== id) : [...lista, id])
  const notaRapida = n => setNotas(t => (t.toLowerCase().includes(n.toLowerCase()) ? t : t ? `${t}, ${n.toLowerCase()}` : n))

  function agregar() {
    alAgregar({ ...linea, menu_item_id: plato.id, nombre: plato.nombre, notas: notas.trim() || null, cantidad })
  }

  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta elegir-plato" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>{plato.nombre}</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        {publico && plato.descripcion && <p className="tenue">{plato.descripcion}</p>}

        {plato.presentaciones?.length > 1 && (
          <div className="ep-presentaciones">
            {plato.presentaciones.map(p => (
              <button key={p.id} className={`ep-pres ${p.id === presId ? 'activo' : ''}`} onClick={() => setPresId(p.id)}>
                <strong>{p.nombre}</strong><small>{pesos(p.precio)}</small>
              </button>
            ))}
          </div>
        )}

        {quitables.length > 0 && (
          <>
            <h3>{publico ? '¿Le quitamos algo?' : 'Trae · toca lo que NO quiere'}</h3>
            <div className="ep-ingredientes">
              {quitables.map(g => (
                <button key={g.id} className={`ep-ing ${sin.includes(g.id) ? 'sin' : ''}`} onClick={() => alterna(sin, setSin, g.id)}>
                  {sin.includes(g.id) ? <><X size={14} /> Sin {g.nombre.toLowerCase()}</> : g.nombre}
                </button>
              ))}
            </div>
          </>
        )}

        {adiciones.length > 0 && (
          <>
            <h3>Adiciones</h3>
            <div className="ep-ingredientes">
              {adiciones.map(g => (
                <button key={g.id} className={`ep-ing extra ${extras.includes(g.id) ? 'activo' : ''}`} onClick={() => alterna(extras, setExtras, g.id)}>
                  {extras.includes(g.id) ? '✓' : '+'} {g.nombre} <small>{pesos(g.precio)}</small>
                </button>
              ))}
            </div>
          </>
        )}

        <h3>Notas</h3>
        {!publico && (
          <div className="chips desplazable">
            {NOTAS_RAPIDAS.map(n => <button key={n} className="chip mini" onClick={() => notaRapida(n)}>{n}</button>)}
          </div>
        )}
        <input className="campo" placeholder={publico ? 'Algo más que debamos saber' : 'Ej: término medio, sin hielo…'} value={notas} maxLength={200}
          onChange={e => setNotas(e.target.value)} />

        <div className="ep-pie">
          <div className="contador grande">
            <button onClick={() => setCantidad(c => Math.max(1, c - 1))} aria-label="Menos"><Minus size={20} /></button>
            <span>{cantidad}</span>
            <button onClick={() => setCantidad(c => Math.min(50, c + 1))} aria-label="Más"><Plus size={20} /></button>
          </div>
          <button className="boton primario grande crece" onClick={agregar}>{textoBoton} · {pesos(linea.precio * cantidad)}</button>
        </div>
        {alQuitar && <button className="boton peligro grande" onClick={alQuitar}>Quitar del pedido</button>}
      </div>
    </div>
  )
}
