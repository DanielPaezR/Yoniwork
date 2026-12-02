import { useState } from 'react'
import { CloudOff, RefreshCw, AlertTriangle, X, ArrowLeft, CircleHelp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { pasoDe } from '../servicios/ayuda'
import { useEnLinea, usePendientes, sincronizar, descartarPendiente, reintentarPendiente } from '../servicios/api'
import { hace } from '../utils/formato'

// Título de la pantalla + estado de conexión y de lo que falta por enviar.
// ayuda: nombre de la pantalla para el botón "?" (abre su paso del tutorial).
export default function Cabecera({ titulo, children, alVolver, ayuda }) {
  const paso = ayuda && pasoDe(ayuda)
  const enLinea = useEnLinea()
  const pendientes = usePendientes()
  const [abierto, setAbierto] = useState(false)
  const conError = pendientes.filter(p => p.error).length

  return (
    <header className="cabecera">
      {alVolver && <button className="icono" onClick={alVolver} aria-label="Volver"><ArrowLeft size={22} /></button>}
      <h1 className="crece">{titulo}</h1>
      <div className="cabecera-acciones">
        {children}
        {paso && <Link to={`/ayuda?ver=${paso}`} className="icono ayuda-boton" aria-label="Cómo se usa esta pantalla"><CircleHelp size={21} /></Link>}
        {(!enLinea || pendientes.length > 0) && (
          <button className={`estado-red ${conError ? 'con-error' : ''}`} onClick={() => setAbierto(true)}>
            {enLinea ? <RefreshCw size={16} /> : <CloudOff size={16} />}
            {pendientes.length > 0 ? `${pendientes.length} por enviar` : 'Sin señal'}
          </button>
        )}
      </div>

      {abierto && (
        <div className="hoja-fondo" onClick={() => setAbierto(false)}>
          <div className="hoja" onClick={e => e.stopPropagation()}>
            <div className="hoja-titulo">
              <h2>{enLinea ? 'Por enviar' : 'Estás sin señal'}</h2>
              <button className="icono" onClick={() => setAbierto(false)}><X size={20} /></button>
            </div>
            <p className="tenue">
              {enLinea
                ? 'Esto se guardó en el celular y se está enviando.'
                : 'Puedes seguir registrando. Todo queda guardado en el celular y se envía solo cuando vuelva la señal.'}
            </p>
            {pendientes.map(p => (
              <div key={p.id} className="pendiente">
                <div>
                  <strong>{p.descripcion || p.ruta}</strong>
                  <small>{hace(p.creado)}</small>
                  {p.error && <small className="error"><AlertTriangle size={12} /> {p.error}</small>}
                </div>
                {p.error && (
                  <div className="fila">
                    <button className="boton chico" onClick={() => reintentarPendiente(p.id)}>Reintentar</button>
                    <button className="boton chico peligro" onClick={() => descartarPendiente(p.id)}>Descartar</button>
                  </div>
                )}
              </div>
            ))}
            {enLinea && pendientes.length > 0 && (
              <button className="boton primario" onClick={sincronizar}>Enviar ahora</button>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
