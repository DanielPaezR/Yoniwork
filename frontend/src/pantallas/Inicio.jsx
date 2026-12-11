import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, Store, Truck, Users, CalendarHeart, CalendarDays, Bell, PenLine, Mic } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import NuevoMovimiento from '../componentes/NuevoMovimiento'
import PorRecibir from '../componentes/PorRecibir'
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
  const dia = useDatos(esAdmin ? `/finanzas/resumen?desde=${h}&hasta=${h}` : null)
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
  const recargar = () => { mes.recargar(); dia.recargar(); inicio.recargar() }
  // Las cajas por recibir ya salen en su propia tarjeta (PorRecibir).
  const atencion = (avisos.datos || []).filter(a => !a.id.startsWith('caja-recibir-'))
  const nAvisos = (avisos.datos || []).length

  const m = mes.datos
  const d = dia.datos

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
          <section className="tarjeta destacada">
            <small>Plata disponible</small>
            <strong className="cifra-grande">{m ? pesos(m.total_disponible) : '—'}</strong>
            <div className="mini-saldos">
              {m?.saldos.map(s => (
                <span key={s.id} style={{ '--color': s.color }}>{s.nombre} <b>{pesosCorto(s.saldo)}</b></span>
              ))}
            </div>
          </section>

          <button className="anotar-barra" onClick={() => setAnotar(true)}>
            <PenLine size={20} />
            <span className="crece"><b>Anotar algo…</b> escribe o dicta</span>
            <Mic size={18} />
          </button>

          <AgendaHoy />

          <PorRecibir compacto />

          {atencion.length > 0 && (
            <section className="tarjeta lista-avisos">
              <div className="fila-titulo">
                <h3>Pendiente</h3>
                {atencion.length > 3 && <Link to="/avisos" className="tenue">Ver los {atencion.length}</Link>}
              </div>
              {atencion.slice(0, 3).map(a => <FilaAviso key={a.id} a={a} />)}
            </section>
          )}

          <div className="acciones-rapidas">
            <button className="accion ingreso" onClick={() => setNuevo('ingreso')}><ArrowDownLeft /> Ingreso</button>
            <button className="accion egreso" onClick={() => setNuevo('egreso')}><ArrowUpRight /> Gasto</button>
          </div>

          {inicio.datos?.negocios.map(n => <ResumenNegocio key={n.id} n={n} hoy={inicio.datos.hoy} lunes={inicio.datos.lunes} />)}

          <section className="tarjeta periodo">
            <div><small>Hoy entró</small><strong className="positivo">{d ? pesosCorto(d.periodo.ingresos) : '—'}</strong></div>
            <div><small>Hoy salió</small><strong className="negativo">{d ? pesosCorto(d.periodo.egresos) : '—'}</strong></div>
            <div><small>Neto del mes</small><strong>{m ? pesosCorto(m.periodo.neto) : '—'}</strong></div>
          </section>

          {m?.por_negocio.length > 0 && (
            <section className="tarjeta">
              <h3>Este mes por negocio</h3>
              {m.por_negocio.map(n => (
                <div key={n.negocio_id ?? 'g'} className="fila-negocio">
                  <span className="punto" style={{ background: n.color }} />
                  <span className="crece">{n.nombre}</span>
                  <strong className={n.ingresos - n.egresos < 0 ? 'negativo' : 'positivo'}>{pesosCorto(n.ingresos - n.egresos)}</strong>
                </div>
              ))}
            </section>
          )}
        </>
      )}

      {esAdmin && <AvisosNomina />}
      {esAdmin && <AvisosProveedores soloDeudas />}

      <section className="atajos">
        <Link to="/caja"><Store /> Caja del día</Link>
        <Link to="/proveedores"><Truck /> Proveedores</Link>
        {esAdmin && <Link to="/agenda"><CalendarDays /> Agenda</Link>}
        {esAdmin && <Link to="/personal"><Users /> Personal</Link>}
        <Link to="/reservas"><CalendarHeart /> Reservas</Link>
      </section>

      {anotar && <AnotarRapido enviar={enviar} listas={listas} alCerrar={() => setAnotar(false)} alGuardado={setListo} />}
      {listo && <div key={listo} className="aviso-listo" onAnimationEnd={() => setListo(null)}>✓ {listo}</div>}
      {nuevo && <NuevoMovimiento tipoInicial={nuevo} alCerrar={() => setNuevo(null)} alGuardar={recargar} />}
    </>
  )
}
