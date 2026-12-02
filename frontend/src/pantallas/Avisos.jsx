// Centro de avisos: lo que necesita atención ahora, de todos los negocios
// que ve la persona, y el interruptor de notificaciones del celular.
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, AlertTriangle, Info, ChevronRight, RefreshCw } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import ActivarNotificaciones from '../componentes/ActivarNotificaciones'
import { useDatos } from '../servicios/api'
import { hace as haceTexto } from '../utils/formato'

export const ICONO_NIVEL = { rojo: AlertCircle, amarillo: AlertTriangle, info: Info }

export function FilaAviso({ a }) {
  const Icono = ICONO_NIVEL[a.nivel] || Info
  return (
    <Link to={a.url} className={`aviso-fila nivel-${a.nivel}`}>
      <Icono size={18} />
      <div className="crece">
        <strong>{a.titulo}</strong>
        {a.detalle && <small>{a.detalle}</small>}
      </div>
      <ChevronRight size={16} className="tenue" />
    </Link>
  )
}

export default function Avisos() {
  const avisos = useDatos('/avisos')
  const navegar = useNavigate()
  const lista = avisos.datos || []
  return (
    <>
      <Cabecera titulo="Avisos" ayuda="avisos" alVolver={() => navegar(-1)}>
        <button className="icono" onClick={avisos.recargar} aria-label="Actualizar"><RefreshCw size={18} /></button>
      </Cabecera>
      {avisos.desdeCache && avisos.en && <p className="aviso">Sin señal: avisos de {haceTexto(avisos.en)}.</p>}
      {avisos.datos && !lista.length && (
        <section className="tarjeta todo-al-dia">
          <strong>Todo al día ✨</strong>
          <small className="tenue">No hay nada pendiente por ahora.</small>
        </section>
      )}
      {lista.length > 0 && <section className="tarjeta lista-avisos">{lista.map(a => <FilaAviso key={a.id} a={a} />)}</section>}
      <ActivarNotificaciones />
    </>
  )
}
