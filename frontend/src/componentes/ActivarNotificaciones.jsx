// Tarjeta para activar las notificaciones en este celular. En modo
// "invitacion" solo aparece si todavía no están activas y se puede cerrar.
import { useEffect, useState } from 'react'
import { BellRing, BellOff, Send, X } from 'lucide-react'
import { sesion } from '../servicios/api'
import { activar, desactivar, probar, activasEnEsteCelular, soporte, permiso } from '../servicios/notificaciones'

const CLAVE_CERRADA = 'invitacion_notif_cerrada'

export default function ActivarNotificaciones({ invitacion = false, texto }) {
  const [activas, setActivas] = useState(null)
  const [trabajando, setTrabajando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [cerrada, setCerrada] = useState(() => { try { return invitacion && localStorage.getItem(CLAVE_CERRADA) === '1' } catch { return false } })
  const s = soporte()

  useEffect(() => { activasEnEsteCelular().then(setActivas) }, [])

  async function hacer(fn, ok) {
    setTrabajando(true); setMensaje('')
    try { await fn(); setMensaje(ok) } catch (e) { setMensaje(e.message) }
    setActivas(await activasEnEsteCelular())
    setTrabajando(false)
  }

  if (invitacion && (activas !== false || cerrada || s !== 'ok' || permiso() === 'denied')) return null

  if (invitacion) {
    return (
      <section className="tarjeta invitacion-notif">
        <BellRing size={20} />
        <div className="crece">
          <strong>Activa las notificaciones</strong>
          <small>{texto || 'Te avisamos aunque el celular esté bloqueado.'}</small>
          {mensaje && <small className="aviso-texto">{mensaje}</small>}
        </div>
        <button className="boton primario chico" disabled={trabajando} onClick={() => hacer(activar, '')}>Activar</button>
        <button className="icono" aria-label="Ahora no" onClick={() => { setCerrada(true); try { localStorage.setItem(CLAVE_CERRADA, '1') } catch {} }}><X size={16} /></button>
      </section>
    )
  }

  return (
    <section className="tarjeta">
      <div className="fila-titulo">
        <h3>{activas ? <BellRing size={15} /> : <BellOff size={15} />} Notificaciones en este celular</h3>
        {activas !== null && <span className={`etiqueta ${activas ? 'verde' : ''}`}>{activas ? 'Activas' : 'Apagadas'}</span>}
      </div>
      {s === 'ios-instalar' && <p className="tenue">En iPhone, primero instala la app: en Safari toca Compartir → <b>Agregar a inicio</b>, ábrela desde ese ícono y vuelve aquí.</p>}
      {s === 'no' && <p className="tenue">Este navegador no permite notificaciones. Usa Chrome en Android o Safari en iPhone (con la app instalada).</p>}
      {s === 'ok' && permiso() === 'denied' && <p className="tenue">Las bloqueaste antes. Ve a los ajustes del navegador → Notificaciones → permite YoniWork, y vuelve a tocar Activar.</p>}
      {s === 'ok' && !activas && permiso() !== 'denied' && <p className="tenue">Te llegan aunque la app esté cerrada: {sesion.usuario()?.rol === 'admin' ? 'cierres de caja, pagos que vencen, cajas que quedaron abiertas y el resumen de la mañana.' : 'pedidos por QR, mesas llamando, las reservas del día y si la caja quedó abierta.'}</p>}
      {mensaje && <p className="aviso">{mensaje}</p>}
      {s === 'ok' && (
        <div className="fila">
          {activas
            ? <>
                <button className="boton chico" disabled={trabajando} onClick={() => hacer(probar, 'Enviada. Debería llegarte en unos segundos.')}><Send size={14} /> Enviar una de prueba</button>
                <button className="boton chico" disabled={trabajando} onClick={() => hacer(desactivar, 'Listo, este celular ya no recibe notificaciones.')}>Apagar</button>
              </>
            : <button className="boton primario" disabled={trabajando} onClick={() => hacer(activar, '¡Listo! Ya te llegan las notificaciones.')}><BellRing size={16} /> Activar</button>}
        </div>
      )}
    </section>
  )
}
