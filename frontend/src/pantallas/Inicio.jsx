import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, NotebookPen, Truck, Users, CalendarHeart, Bell, PenLine, Mic } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import NuevoMovimiento from '../componentes/NuevoMovimiento'
import CierresCaja from '../componentes/CierresCaja'
import AvisosProveedores from '../componentes/AvisosProveedores'
import AvisosNomina from '../componentes/AvisosNomina'
import ResumenNegocio from '../componentes/ResumenNegocio'
import AgendaHoy from '../componentes/AgendaHoy'
import AnotarRapido from '../componentes/AnotarRapido'
import ActivarNotificaciones from '../componentes/ActivarNotificaciones'
import SugerenciaInstalar from '../componentes/SugerenciaInstalar'
import { FilaAviso } from './Avisos'
import { useDatos, usePendientes, escribir, uuid } from '../servicios/api'
import { aplicarListas } from '../servicios/listas'
import { pesos, pesosCorto, hoy } from '../utils/formato'

function saludo() {
  const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Bogota', hour: 'numeric', hour12: false }))
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
}

export default function Inicio({ usuario }) {
  const esAdmin = usuario.rol === 'admin'
  const h = hoy()
  const mes = useDatos(esAdmin ? `/finanzas/resumen?desde=${h.slice(0, 8)}01&hasta=${h}` : null)
  const inicio = useDatos('/inicio')
  const avisos = useDatos('/avisos')
  const [nuevo, setNuevo] = useState(null)
  // Anotar rápido desde el inicio (lo mismo que en la agenda).
  const [anotar, setAnotar] = useState(false)
  const [listo, setListo] = useState(null)
  const [locales, setLocales] = useState([])
  const pendientes = usePendientes()
  const listasDatos = useDatos(esAdmin ? '/listas' : null)
  const listas = aplicarListas(listasDatos.datos, [...pendientes, ...locales]) || []
  async function enviar(ruta, cuerpo, metodo, descripcion) {
    const op = { ruta, metodo, cuerpo: { ...cuerpo, client_uuid: cuerpo.client_uuid || uuid() }, creado: Date.now() }
    setLocales(l => [...l, op])
    try {
      await escribir(ruta, op.cuerpo, { metodo, descripcion })
      if (ruta.startsWith('/listas')) await listasDatos.recargar()
    } catch (e) {
      alert(e.message)
    } finally {
      setLocales(l => l.filter(x => x !== op))
      if (ruta.startsWith('/agenda')) window.dispatchEvent(new Event('agenda-cambio'))
    }
  }
  const recargar = () => { mes.recargar(); inicio.recargar() }
  // Lo del personal y los proveedores ya sale en su propia tarjeta.
  const atencion = (avisos.datos || []).filter(a => !/^(nomina|proveedores)-/.test(a.id))
  const nAvisos = (avisos.datos || []).length

  const m = mes.datos

  return (
    <>
      <Cabecera titulo={`${saludo()}, ${usuario.nombre.split(' ')[0]}`} ayuda="inicio">
        <Link to="/avisos" className="icono con-insignia" aria-label={`Avisos (${nAvisos})`}>
          <Bell size={22} />
          {nAvisos > 0 && <b className="insignia-nav">{nAvisos}</b>}
        </Link>
      </Cabecera>

      <SugerenciaInstalar />
      <ActivarNotificaciones invitacion texto="Cierres de caja, pagos que vencen y un resumen cada mañana, aunque la app esté cerrada." />

      {esAdmin && (
        <>
          <Link to="/finanzas" className="tarjeta destacada">
            <small>Plata disponible ›</small>
            <strong className="cifra-grande">{m ? pesos(m.total_disponible) : '—'}</strong>
            <div className="mini-saldos">
              {m?.saldos.map(s => (
                <span key={s.id} style={{ '--color': s.color }}>{s.nombre} <b>{pesosCorto(s.saldo)}</b></span>
              ))}
            </div>
          </Link>

          <div className="acciones-rapidas">
            <button className="accion egreso" onClick={() => setNuevo('egreso')}><ArrowUpRight /> Gasto</button>
            <button className="accion ingreso" onClick={() => setNuevo('ingreso')}><ArrowDownLeft /> Ingreso</button>
          </div>

          <button className="anotar-barra" onClick={() => setAnotar(true)}>
            <PenLine size={20} />
            <span className="crece"><b>Anotar algo…</b> escribe o dicta</span>
            <Mic size={18} />
          </button>

          <AgendaHoy />

          <CierresCaja />

          {atencion.length > 0 && (
            <section className="tarjeta lista-avisos">
              <div className="fila-titulo">
                <h3>Pendiente</h3>
                {atencion.length > 3 && <Link to="/avisos" className="tenue">Ver los {atencion.length}</Link>}
              </div>
              {atencion.slice(0, 3).map(a => <FilaAviso key={a.id} a={a} />)}
            </section>
          )}

          {inicio.datos?.negocios.map(n => <ResumenNegocio key={n.id} n={n} hoy={inicio.datos.hoy} lunes={inicio.datos.lunes} />)}
        </>
      )}

      {esAdmin && <AvisosNomina />}
      {esAdmin && <AvisosProveedores soloDeudas alPagar={recargar} />}

      <section className="atajos">
        <Link to="/proveedores"><Truck /> Proveedores</Link>
        <Link to="/clientes"><NotebookPen /> Clientes y fiados</Link>
        {esAdmin && <Link to="/personal"><Users /> Personal</Link>}
        <Link to="/reservas"><CalendarHeart /> Reservas</Link>
      </section>

      {anotar && <AnotarRapido enviar={enviar} listas={listas} alCerrar={() => setAnotar(false)} alGuardado={setListo} />}
      {listo && <div key={listo} className="aviso-listo" onAnimationEnd={() => setListo(null)}>✓ {listo}</div>}
      {nuevo && <NuevoMovimiento tipoInicial={nuevo} alCerrar={() => setNuevo(null)} alGuardar={recargar} />}
    </>
  )
}
