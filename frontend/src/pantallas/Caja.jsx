import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Link } from 'react-router-dom'
import { Plus, Receipt, Lock, ShoppingBag, Clock, Ticket, QrCode, NotebookPen } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import { useDatos, escribir, uuid, pedir } from '../servicios/api'
import { useCaja, refCuenta, totalDe, negocioCaja, esDeAntes } from '../servicios/caja'
import { pesos, pesosCorto, aNumero, conPuntos, hace, fechaHora, diaDe } from '../utils/formato'
import GastoCaja from '../componentes/GastoCaja'
import NuevoMovimiento from '../componentes/NuevoMovimiento'
import CerrarCaja from '../componentes/CerrarCaja'
import EntregarCaja from '../componentes/EntregarCaja'
import CierresCaja from '../componentes/CierresCaja'
import Transferencias from '../componentes/Transferencias'
import TotalTransferencias from '../componentes/TotalTransferencias'
import { CuentasAbiertas, Vendido } from '../componentes/DetalleCuenta'
import ActivarNotificaciones from '../componentes/ActivarNotificaciones'
import SugerenciaInstalar from '../componentes/SugerenciaInstalar'
import PlanoMesas from '../componentes/PlanoMesas'
import Domicilios from '../componentes/Domicilios'
import HoraEntrega, { YA, horaDe } from '../componentes/HoraEntrega'
import { Hoja } from '../componentes/InventarioHojas'
import { AvisoClave } from '../componentes/CambiarClave'

export default function Caja({ usuario }) {
  const esAdmin = usuario.rol === 'admin'
  const esMesero = usuario.rol === 'mesero'
  const { datos: negocios } = useDatos('/negocios')
  const [negocioId, setNegocioId] = useState(negocioCaja() || null)
  const id = negocioId || negocios?.[0]?.id || null
  const negocio = negocios?.find(n => n.id === id)
  const caja = useCaja(id)
  const { datos: cuentasDinero } = useDatos(esAdmin ? '/cuentas' : null)
  const cuentaDe = cuentasDinero?.find(c => c.negocio_id === id && (c.tipo === 'nequi' || c.tipo === 'banco'))
  const [hojaAbierta, setHoja] = useState(null)
  const [correcciones, setCorrecciones] = useState(0) // al corregir un pago cambian los totales
  const alCorregirPago = () => { caja.recargar(); setCorrecciones(n => n + 1) }
  const [nuevoLlevar, setNuevoLlevar] = useState(null) // { nombre, para_cuando } del pedido que se está creando
  const [porLimpiar, setPorLimpiar] = useState(null)
  const navegar = useNavigate()

  // Se refresca sola para ver mesas nuevas, pedidos QR y lo que sale de cocina.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') caja.recargar() }, 15000)
    return () => clearInterval(t)
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  function elegirNegocio(nid) {
    localStorage.setItem('negocio_caja', nid)
    setNegocioId(nid)
  }

  const e = caja.estado

  const mesaDe = (cuentas, mesa) => cuentas.find(c => c.mesa_id === mesa.id || (c.mesas_unidas || []).includes(mesa.id))
  async function abrirCuenta(mesa, estado, { llevar = null } = {}) {
    if (estado?.estado === 'limpiar') return setPorLimpiar(mesa)
    const existente = mesa ? mesaDe(e.cuentas, mesa) : null
    if (existente) return navegar(`/caja/cuenta/${refCuenta(existente)}?negocio=${id}`)
    const cuerpo = { negocio_id: id, mesa_id: mesa?.id || null, client_uuid: uuid(), ...(llevar ? { para_llevar: true, para_cuando: llevar.para_cuando } : {}) }
    if (!mesa) {
      const nombre = llevar ? llevar.nombre.trim() : prompt('¿A nombre de quién? (barra, para llevar…)', 'Barra')
      if (nombre === null) return
      cuerpo.nombre = nombre || (llevar ? 'Para llevar' : 'Barra')
    }
    try {
      await escribir('/caja/cuentas', cuerpo, { descripcion: `Abrir cuenta ${mesa ? 'mesa ' + mesa.nombre : cuerpo.nombre}` })
      navegar(`/caja/cuenta/${cuerpo.client_uuid}?negocio=${id}`)
    } catch (err) {
      // Otro mesero la abrió un momento antes: se va a esa misma cuenta.
      if (err.estado === 409 && mesa) {
        try {
          const est = await pedir('GET', `/caja/estado?negocio_id=${id}`)
          const suya = mesaDe(est.cuentas || [], mesa)
          caja.recargar()
          if (suya) { alert(`${err.message}. Te llevo a esa cuenta para que no se pida doble.`); return navegar(`/caja/cuenta/${refCuenta(suya)}?negocio=${id}`) }
        } catch {}
      }
      alert(err.message)
      caja.recargar()
    }
  }

  // Cover de la noche: cuenta "Cover" con los covers y directo a cobrar.
  async function venderCover() {
    const ev = e.evento
    const n = Number(prompt(`¿Cuántos covers? (${pesos(ev.cover)} c/u)`, '1'))
    if (!(n > 0)) return
    const cuerpo = { negocio_id: id, nombre: `Cover ×${n}`, client_uuid: uuid() }
    try {
      await escribir('/caja/cuentas', cuerpo, { descripcion: `Cover ×${n}` })
      await escribir(`/caja/cuentas/${cuerpo.client_uuid}/items`,
        { cover_evento_id: ev.id, cantidad: n, nombre: `Cover · ${ev.nombre}`, precio: ev.cover, client_uuid: uuid() },
        { descripcion: `Cover ×${n}` })
      navegar(`/caja/cuenta/${cuerpo.client_uuid}?negocio=${id}&cobrar=1`)
    } catch (err) {
      alert(err.message)
      caja.recargar()
    }
  }
  const porConfirmar = (e?.cuentas || []).reduce((a, c) => a + (c.por_confirmar || 0), 0)

  return (
    <>
      <Cabecera titulo={negocio ? negocio.nombre : 'Caja'} ayuda="caja" />
      <AvisoClave />

      {esAdmin && (
        <>
          <div className="chips desplazable">
            {(negocios || []).map(n => (
              <button key={n.id} className={`chip cuenta ${id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
                onClick={() => elegirNegocio(n.id)}>{n.nombre}</button>
            ))}
          </div>
          {id && <CierresCaja key={`c${id}`} negocioId={id} alCambiar={alCorregirPago} />}
          {id && <TotalTransferencias key={`${id}-${correcciones}`} negocioId={id} cuenta={cuentaDe?.nombre} alAbrir={() => setHoja('transferencias')} />}
        </>
      )}

      {!esAdmin && <SugerenciaInstalar />}
      {!esAdmin && <ActivarNotificaciones invitacion texto={negocio?.pedidos_qr ? 'Te avisamos cuando una mesa pida por QR o llame al mesero, aunque el celular esté bloqueado.' : 'Te avisamos de las reservas del día y si la caja quedó abierta.'} />}

      {caja.desdeCache && caja.en && <p className="aviso">Sin señal: datos de {hace(caja.en)}. Lo que registres se envía al volver.</p>}
      {caja.cargando && <p className="tenue">Cargando…</p>}
      {caja.error && !e && <p className="error">{caja.error}</p>}

      {e && !e.turno && esMesero && <section className="tarjeta abrir-caja"><h2>La caja está cerrada</h2><p className="tenue">Cuando el encargado la abra, aquí aparecen las mesas para tomar pedidos.</p></section>}
      {e && !e.turno && !esMesero && <AbrirCaja negocioId={id} baseSugerida={e.base_sugerida} quedo={e.quedo} cerradoLocal={e.cerrado_local} alAbrir={caja.recargar} />}

      {e?.turno && esDeAntes(e.turno) && (
        <section className="tarjeta caja-de-antes">
          <h3>Esta caja es del {diaDe(e.turno.abierto_en)}</h3>
          {esMesero ? <p>Dile al encargado que la cierre y abra la de hoy antes de tomar pedidos.</p> : (
            <>
              <p>No se cerró. Ciérrala para poder abrir la de hoy.</p>
              <button className="boton primario grande" onClick={() => setHoja('cerrar')}><Lock size={16} /> Cerrar esa caja</button>
            </>
          )}
        </section>
      )}

      {e?.turno && (
        <>
          {esAdmin && e.turno.quedo != null && Math.abs(e.turno.quedo - e.turno.base_inicial) > 0.5 && (
            <p className="aviso">Abrieron con {pesos(e.turno.base_inicial)}, pero en el último cierre quedaron {pesos(e.turno.quedo)}.</p>
          )}
          {/* Cuánto se ha vendido y por dónde entró solo lo ve Yoni; el encargado, el efectivo que debería tener. */}
          {!esAdmin && !esMesero && e.resumen.en_caja != null && (
            <section className="tarjeta en-caja">
              <div className="crece"><small>Deberías tener en la caja</small><strong>{pesos(e.resumen.en_caja)}</strong>
                <button className="texto-boton" onClick={() => setHoja('base')}>Con la base de {pesos(e.resumen.base)} · Corregir</button></div>
              {e.resumen.propinas?.efectivo > 0 && <p>💛 Aparte, {pesos(e.resumen.propinas.efectivo)} de propinas</p>}
            </section>
          )}
          {esAdmin && <><section className="tarjeta periodo">
            <button onClick={() => setHoja('vendido')}><small>Vendido ›</small><strong>{pesosCorto(e.resumen.ventas_total)}</strong>
              <em className="tenue">{e.resumen.cuentas_pagadas} cuenta{e.resumen.cuentas_pagadas === 1 ? '' : 's'}</em></button>
            <button onClick={() => setHoja('abiertas')}><small>Abierto en mesas ›</small><strong>{pesosCorto(e.resumen.cuentas_abiertas_total)}</strong>
              <em className="tenue">{e.resumen.cuentas_abiertas} abierta{e.resumen.cuentas_abiertas === 1 ? '' : 's'}</em></button>
            <button onClick={() => setHoja('base')}><small>Efectivo en caja</small><strong>{pesosCorto(e.resumen.efectivo_esperado)}</strong>
              <em className="tenue">base {pesosCorto(e.resumen.base)} ›</em></button>
          </section>
          {e.resumen.propinas?.total > 0 && <p className="propinas-hoy">💛 Propinas del turno: <b>{pesosCorto(e.resumen.propinas.total)}</b>{e.resumen.propinas.efectivo > 0 ? ` · ${pesosCorto(e.resumen.propinas.efectivo)} en efectivo para repartir` : ''}</p>}</>}

          {porConfirmar > 0 && (
            <Link to="/barra" className="aviso aviso-link"><QrCode size={15} /> {porConfirmar} pedido{porConfirmar === 1 ? '' : 's'} {porConfirmar === 1 ? 'nuevo' : 'nuevos'} por confirmar</Link>
          )}
          {e.evento && <p className="evento-hoy">🎉 Hoy: <b>{e.evento.nombre}</b>{e.evento.cobra_cover ? ` · cover ${pesosCorto(e.evento.cover)}` : ''}</p>}

          <PlanoMesas key={id} negocioId={id} mesas={caja.mesas} cuentas={e.cuentas} llamados={e.llamados} alTocar={abrirCuenta} alGuardar={caja.recargar} esDisco={negocio?.tipo === 'discoteca'} puedeAcomodar={!esMesero} />

          {negocio?.tipo !== 'discoteca' && <Domicilios negocioId={id} negocio={negocio} cuentas={e.cuentas} recargar={caja.recargar} />}

          {e.cuentas.filter(c => !c.mesa_id && c.tipo !== 'domicilio').length > 0 && (
            <section className="tarjeta">
              <h3>Barra y para llevar</h3>
              {e.cuentas.filter(c => !c.mesa_id && c.tipo !== 'domicilio').map(c => (
                <button key={refCuenta(c)} className="movimiento" onClick={() => navegar(`/caja/cuenta/${refCuenta(c)}?negocio=${id}`)}>
                  <span className="icono-mov">{c.para_llevar ? '🥡' : <ShoppingBag size={16} />}</span>
                  <div className="crece"><strong>{c.nombre || 'Sin nombre'}</strong><small>{c.para_llevar ? `${horaDe(c) ? `🕐 ${horaDe(c)}` : 'Para llevar'} · ` : ''}{c.items.length} platos · {fechaHora(c.abierta_en)}{c.atienden?.length ? ` · 👥 ${c.atienden.map(p => p.nombre.split(' ')[0]).join(', ')}` : ''}</small></div>
                  <span>{pesos(totalDe(c))}</span>
                </button>
              ))}
            </section>
          )}

          <div className="acciones-rapidas">
            {negocio?.tipo === 'discoteca' && <button className="accion" onClick={() => abrirCuenta(null)}><ShoppingBag /> Venta en barra</button>}
            {negocio?.tipo !== 'discoteca' && <button className="accion" onClick={() => setNuevoLlevar({ nombre: '', para_cuando: YA })}><ShoppingBag /> Para llevar</button>}
            {e.evento?.cobra_cover && !esMesero && <button className="accion cover" onClick={venderCover}><Ticket /> Cover</button>}
            {!esMesero && <button className="accion" onClick={() => navegar('/clientes')}><NotebookPen /> Clientes y fiados</button>}
            {!esMesero && <button className="accion egreso" onClick={() => setHoja('gasto')}><Receipt /> Gasto de caja</button>}
          </div>

          {!esMesero && e.gastos.length > 0 && (
            <section className="tarjeta">
              <h3>Gastos de caja · {pesos(e.resumen.gastos_total)}</h3>
              {e.gastos.map(g => (
                <div key={g.client_uuid || g.id} className={`movimiento ${g.pendiente ? 'pendiente-envio' : ''}`}>
                  <div className="crece">
                    <strong>{g.descripcion}</strong>
                    <small>{g.pendiente && <Clock size={11} />} {fechaHora(g.creado_en)}{g.usuario ? ' · ' + g.usuario : ''}</small>
                  </div>
                  <span className="negativo">−{pesos(g.monto)}</span>
                </div>
              ))}
            </section>
          )}

          {e.resumen.platos_top.length > 0 && (
            <section className="tarjeta">
              <h3>Lo que más ha salido hoy</h3>
              {e.resumen.platos_top.map(p => (
                <div key={p.nombre} className="fila-negocio"><span className="crece">{p.nombre}</span><strong>{p.cantidad}</strong></div>
              ))}
            </section>
          )}

          {!esMesero && <button className="boton grande" onClick={() => setHoja('cerrar')}><Lock size={16} /> Cerrar caja</button>}
          <p className="tenue centrado">Abierta {fechaHora(e.turno.abierto_en)}</p>
        </>
      )}

      {hojaAbierta === 'transferencias' && <Hoja titulo="Transferencias" alCerrar={() => setHoja(null)}><Transferencias key={id} negocioId={id} /></Hoja>}

      {hojaAbierta === 'vendido' && e?.turno && <Hoja titulo="Vendido en este turno" alCerrar={() => setHoja(null)}><Vendido negocioId={id} turnoId={e.turno.id} alCambiar={alCorregirPago} /></Hoja>}
      {hojaAbierta === 'abiertas' && e?.turno && <Hoja titulo="Abierto en mesas" alCerrar={() => setHoja(null)}><CuentasAbiertas cuentas={e.cuentas} mesas={caja.mesas?.mesas || []} /></Hoja>}

      {nuevoLlevar && (
        <Hoja titulo="Pedido para llevar" alCerrar={() => setNuevoLlevar(null)}>
          <form onSubmit={async ev => { ev.preventDefault(); if (nuevoLlevar.enviando) return; setNuevoLlevar({ ...nuevoLlevar, enviando: true }); await abrirCuenta(null, null, { llevar: nuevoLlevar }); setNuevoLlevar(null) }}>
            <input className="campo" autoFocus placeholder="¿A nombre de quién?" maxLength={60} value={nuevoLlevar.nombre} onChange={ev => setNuevoLlevar({ ...nuevoLlevar, nombre: ev.target.value })} />
            <HoraEntrega titulo="¿Para qué hora?" valor={nuevoLlevar.para_cuando} alCambiar={h => setNuevoLlevar({ ...nuevoLlevar, para_cuando: h })} />
            <button className="boton primario grande" disabled={nuevoLlevar.enviando}>Tomar el pedido</button>
          </form>
        </Hoja>
      )}
      {porLimpiar && (
        <Hoja titulo={`${porLimpiar.nombre}: por limpiar`} alCerrar={() => setPorLimpiar(null)}>
          <p className="tenue">Ya se cobró. Cuando la limpien y le pongan ají, sal, palillos y servilletas, márcala lista.</p>
          <button className="boton exito grande" onClick={async () => {
            try { await escribir(`/mesas/${porLimpiar.id}/limpia`, {}, { descripcion: `${porLimpiar.nombre} limpia` }) } catch (err) { alert(err.message) }
            setPorLimpiar(null); caja.recargar()
          }}>✓ Ya está limpia</button>
          <button className="boton grande" onClick={() => { const m = porLimpiar; setPorLimpiar(null); abrirCuenta(m) }}>Llegaron clientes: tomar pedido</button>
        </Hoja>
      )}
      {hojaAbierta === 'base' && e?.turno && <CorregirBase negocioId={id} turno={e.turno} alCerrar={() => setHoja(null)} alGuardar={caja.recargar} />}
      {hojaAbierta === 'gasto' && esAdmin && <NuevoMovimiento cajaInicial={id} alCerrar={() => setHoja(null)} alGuardar={caja.recargar} />}
      {hojaAbierta === 'gasto' && !esAdmin && <GastoCaja negocioId={id} alCerrar={() => setHoja(null)} alGuardar={caja.recargar} esDisco={negocio?.tipo === 'discoteca'} />}
      {hojaAbierta === 'cerrar' && e?.turno && !esAdmin && <EntregarCaja negocioId={id} estado={e} alCerrar={() => setHoja(null)} alGuardar={caja.recargar} />}
      {hojaAbierta === 'cerrar' && e?.turno && esAdmin && (
        <CerrarCaja negocioId={id} estado={e} alCerrar={() => setHoja(null)} alGuardar={caja.recargar} esDisco={negocio?.tipo === 'discoteca'} />
      )}
    </>
  )
}

// Si al abrir escribieron mal la base, se arregla aquí sin cerrar la caja.
function CorregirBase({ negocioId, turno, alCerrar, alGuardar }) {
  const [base, setBase] = useState(Number(turno.base_inicial) || 0)
  const [error, setError] = useState('')
  async function guardar() {
    try {
      await escribir('/caja/base', { negocio_id: negocioId, turno_id: turno.id, base_inicial: base }, { descripcion: `Base de la caja: ${pesos(base)}` })
      alGuardar()
      alCerrar()
    } catch (e) { setError(e.message) }
  }
  return (
    <Hoja titulo="Corregir la base" alCerrar={alCerrar}>
      <p className="tenue">¿Con cuánto efectivo empezó hoy la caja?</p>
      <div className="monto-grande">
        <span>$</span>
        <input inputMode="numeric" aria-label="Base" value={conPuntos(base)} placeholder="0" style={{ width: `${Math.max(1, conPuntos(base).length) + 0.5}ch` }} onChange={ev => setBase(aNumero(ev.target.value))} />
      </div>
      {error && <p className="error">{error}</p>}
      <button className="boton primario grande" onClick={guardar}>Guardar</button>
    </Hoja>
  )
}

function AbrirCaja({ negocioId, baseSugerida, quedo, cerradoLocal, alAbrir }) {
  const [base, setBase] = useState(baseSugerida || 0)
  const [enviando, setEnviando] = useState(false)
  async function abrir() {
    setEnviando(true)
    try {
      await escribir('/caja/abrir', { negocio_id: negocioId, base_inicial: base, fecha: new Date().toISOString() },
        { descripcion: `Abrir caja con base ${pesos(base)}` })
      alAbrir()
    } catch (err) {
      alert(err.message)
      alAbrir()
    } finally {
      setEnviando(false)
    }
  }
  return (
    <section className="tarjeta abrir-caja">
      {cerradoLocal && <p className="aviso">Cierre guardado; se envía al volver la señal.</p>}
      <h2>Abrir caja</h2>
      <p className="tenue">¿Cuánto efectivo encontraste en la caja?</p>
      <div className="monto-grande">
        <span>$</span>
        <input inputMode="numeric" value={conPuntos(base)} placeholder="0"
          style={{ width: `${Math.max(1, conPuntos(base).length) + 0.5}ch` }}
          onChange={ev => setBase(aNumero(ev.target.value))} />
      </div>
      {quedo != null && <p className={base === quedo ? 'tenue' : 'aviso'}>
        {base === quedo ? `En el último cierre quedaron ${pesos(quedo)}.` : `En el último cierre quedaron ${pesos(quedo)}: hay ${pesos(Math.abs(base - quedo))} ${base < quedo ? 'menos' : 'más'}. Ábrela igual; Yoni lo ve.`}
      </p>}
      <button className="boton primario grande" onClick={abrir} disabled={enviando}><Plus size={16} /> Abrir caja</button>
    </section>
  )
}
