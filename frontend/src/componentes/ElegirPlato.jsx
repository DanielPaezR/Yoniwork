// Hoja para pedir un plato con su presentación, lo que se le quita, las
// adiciones, notas y cantidad. La usan el mesero (en la cuenta) y el cliente
// (en el menú QR).
import { useMemo, useState } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import { armar, ingredientesDe, presentacionDe } from '../servicios/platos'
import { pesos } from '../utils/formato'

const NOTAS_RAPIDAS = ['Sin sal', 'Poco picante', 'Bien asado', 'Término medio', 'Aparte la salsa']

// inicial = { presentacion_id, sin, extras, adiciones, notas, cantidad, llevar, puesto } (al editar)
// generales = adiciones de la carta (porción de arroz, huevo…) que se pueden sumar.
// puestos = cuántos puestos tiene la mesa (para pasar el plato a otra persona).
// alCambiarPlato = el cliente cambió de opinión: cambiarlo por otro plato.
export default function ElegirPlato({ plato, inicial = {}, generales = [], publico = false, aviso = null, textoBoton = 'Agregar', puestos = 0, alAgregar, alQuitar, alCambiarPlato, alCerrar }) {
  const [presId, setPresId] = useState(inicial.presentacion_id || presentacionDe(plato)?.id || null)
  const [sin, setSin] = useState(inicial.sin || [])
  const [extras, setExtras] = useState(inicial.extras || [])
  const [adics, setAdics] = useState(inicial.adiciones || [])
  const bebidas = plato.bebidas || []
  const [bebida, setBebida] = useState(bebidas.includes(inicial.bebida) ? inicial.bebida : null)
  const [notas, setNotas] = useState(inicial.notas || '')
  const [cantidad, setCantidad] = useState(inicial.cantidad || 1)
  const [llevar, setLlevar] = useState(!!inicial.llevar)
  const [puesto, setPuesto] = useState(inicial.puesto || null)
  const linea = useMemo(() => armar(plato, { presentacion_id: presId, sin, extras, adiciones: adics, bebida, llevar }, generales), [plato, presId, sin, extras, adics, bebida, llevar, generales])
  const aplican = ingredientesDe(plato, presId)
  const quitables = aplican.filter(g => g.tipo === 'quitar')
  const adiciones = aplican.filter(g => g.tipo === 'extra' && g.precio > 0)
  const presentaciones = (plato.presentaciones || []).filter(p => p.precio > 0 || !publico)
  const alterna = (lista, set, id) => set(lista.includes(id) ? lista.filter(x => x !== id) : [...lista, id])
  const notaRapida = n => setNotas(t => (t.toLowerCase().includes(n.toLowerCase()) ? t : t ? `${t}, ${n.toLowerCase()}` : n))

  function agregar() {
    alAgregar({ ...linea, menu_item_id: plato.id, nombre: plato.nombre, notas: notas.trim() || null, cantidad, ...(puestos ? { puesto } : {}) })
  }

  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta elegir-plato" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>{plato.nombre}</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        {publico && plato.descripcion && <p className="tenue">{plato.descripcion}</p>}
        {aviso && <p className="ep-aviso">{aviso}</p>}

        {presentaciones.length > 1 && (
          <div className="ep-presentaciones">
            {presentaciones.map(p => (
              <button key={p.id} className={`ep-pres ${p.id === presId ? 'activo' : ''}`} onClick={() => setPresId(p.id)}>
                <strong>{p.nombre}</strong><small>{p.precio > 0 ? pesos(p.precio) : 'Falta precio'}</small>
              </button>
            ))}
          </div>
        )}

        {bebidas.length > 0 && (
          <>
            <h3>{publico ? '¿Qué bebida quieres?' : 'Bebida del día'} <small className="ep-requerido">{bebida ? '✓' : 'Elige una'}</small></h3>
            <div className="ep-ingredientes">
              {bebidas.map(b => (
                <button key={b} className={`ep-ing bebida ${bebida === b ? 'activo' : ''}`} onClick={() => setBebida(b)}>🥤 {b}</button>
              ))}
            </div>
          </>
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

        {(adiciones.length > 0 || generales.length > 0) && (
          <>
            <h3>Adiciones</h3>
            <div className="ep-ingredientes">
              {adiciones.map(g => (
                <button key={g.id} className={`ep-ing extra ${extras.includes(g.id) ? 'activo' : ''}`} onClick={() => alterna(extras, setExtras, g.id)}>
                  {extras.includes(g.id) ? '✓' : '+'} {g.nombre} <small>{pesos(g.precio)}</small>
                </button>
              ))}
              {generales.filter(g => !adiciones.some(a => a.nombre.toLowerCase() === g.nombre.toLowerCase())).map(g => (
                <button key={'g' + g.id} className={`ep-ing extra ${adics.includes(g.id) ? 'activo' : ''}`} onClick={() => alterna(adics, setAdics, g.id)}>
                  {adics.includes(g.id) ? '✓' : '+'} {g.nombre} <small>{pesos(g.precio)}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {!publico && (
          <>
            <button className={`ep-llevar ${llevar ? 'activo' : ''}`} onClick={() => setLlevar(v => !v)}>
              🥡 {llevar ? 'Para llevar (empacar)' : 'Para comer aquí · tocar si es para llevar'}
            </button>
            {puestos > 0 && (
              <div className="chips">
                <span className="tenue pequeño">Para:</span>
                <button className={`chip mini ${!puesto ? 'activo' : ''}`} onClick={() => setPuesto(null)}>La mesa</button>
                {Array.from({ length: puestos }, (_, k) => k + 1).map(n => (
                  <button key={n} className={`chip mini ${puesto === n ? 'activo' : ''}`} onClick={() => setPuesto(n)}>Puesto {n}</button>
                ))}
              </div>
            )}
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
          <button className="boton primario grande crece" disabled={!(linea.precio > 0) || (bebidas.length > 0 && !bebida)} onClick={agregar}>
            {bebidas.length > 0 && !bebida ? 'Elige la bebida' : linea.precio > 0 ? `${textoBoton} · ${pesos(linea.precio * cantidad)}` : 'Falta ponerle precio'}
          </button>
        </div>
        {alCambiarPlato && <button className="boton grande" onClick={alCambiarPlato}>🔄 Cambiar por otro plato</button>}
        {alQuitar && <button className="boton peligro grande" onClick={alQuitar}>Quitar del pedido</button>}
      </div>
    </div>
  )
}
