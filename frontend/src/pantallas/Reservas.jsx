import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, PartyPopper, Pencil, Users, Phone, MessageCircle, DoorOpen, Wallet, Sparkles } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import { Hoja, Campo } from '../componentes/InventarioHojas'
import { useDatos, pedir, sesion } from '../servicios/api'
import { negocioCaja } from '../servicios/caja'
import { pesos, pesosCorto, aNumero, conPuntos, hoy, sumarDias, hace } from '../utils/formato'
import { DIAS, DIAS_LARGOS, diaSemana, diaDelMes, nombreMes, horaCorta } from '../servicios/personal'

const ESTADOS = {
  pendiente: ['Pendiente', 'amarilla'], confirmada: ['Confirmada', 'azul'], llego: ['Llegó', 'verde'],
  no_llego: ['No llegó', 'roja'], cancelada: ['Cancelada', ''],
}
const activa = r => ['pendiente', 'confirmada', 'llego'].includes(r.estado)
const avisar = e => alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar esto.' : e.message)
const fechaLarga = f => `${DIAS_LARGOS[diaSemana(f) - 1]} ${diaDelMes(f)} de ${nombreMes(f)}`
const numeroWhatsapp = tel => { const d = String(tel || '').replace(/\D/g, ''); return d.length === 10 && d.startsWith('3') ? '57' + d : d }

export default function Reservas() {
  const esAdmin = sesion.usuario()?.rol === 'admin'
  const esMesero = sesion.usuario()?.rol === 'mesero' // anota reservas; eventos y anticipos los maneja el encargado
  const { datos: negocios } = useDatos('/negocios')
  const [negocioId, setNegocioId] = useState(() => {
    try { return Number(localStorage.getItem('negocio_reservas')) || negocioCaja() } catch { return negocioCaja() }
  })
  const id = negocioId || negocios?.find(n => n.tipo === 'discoteca')?.id || negocios?.[0]?.id || null
  const negocio = negocios?.find(n => n.id === id)
  const h = hoy()
  const [fecha, setFecha] = useState(h)
  const { datos, recargar, desdeCache, en } = useDatos(id ? `/reservas?negocio_id=${id}&fecha=${fecha}` : null)
  const { datos: mesas } = useDatos(id ? `/mesas?negocio_id=${id}` : null)
  const [hoja, setHoja] = useState(null) // { tipo: 'evento' | 'reserva', dato }
  const navegar = useNavigate()

  const dias = useMemo(() => Array.from({ length: 28 }, (_, i) => sumarDias(h, i - 1)), [h])
  const marcas = useMemo(() => new Map((datos?.calendario || []).map(c => [c.fecha, c])), [datos])
  const reservas = datos?.reservas || []
  const activas = reservas.filter(activa)
  const porMesa = new Map(activas.filter(r => r.mesa_id).map(r => [r.mesa_id, r]))
  const sinMesa = activas.filter(r => !r.mesa_id)
  const elegirNegocio = nid => { try { localStorage.setItem('negocio_reservas', nid) } catch {} setNegocioId(nid) }
  const cerrar = () => setHoja(null)
  const guardado = () => { setHoja(null); recargar() }

  // El mapa espera a las reservas: sin ellas, una mesa reservada parecería libre.
  const zonas = mesas && datos ? [
    ...mesas.zonas.map(z => ({ zona: z, mesas: mesas.mesas.filter(m => m.zona_id === z.id) })),
    { zona: null, mesas: mesas.mesas.filter(m => !m.zona_id || !mesas.zonas.some(z => z.id === m.zona_id)) },
  ].filter(g => g.mesas.length) : []

  return (
    <>
      <Cabecera titulo="Eventos y reservas" ayuda="reservas" />
      {esAdmin && (
        <div className="chips desplazable">
          {(negocios || []).map(n => (
            <button key={n.id} className={`chip cuenta ${id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
              onClick={() => elegirNegocio(n.id)}>{n.nombre}</button>
          ))}
        </div>
      )}

      <div className="tira-dias">
        {dias.map(f => {
          const m = marcas.get(f)
          return (
            <button key={f} className={`tira-dia ${f === fecha ? 'activo' : ''} ${f === h ? 'hoy' : ''} ${m?.evento ? 'con-evento' : ''}`} onClick={() => setFecha(f)}>
              <small>{DIAS[diaSemana(f) - 1]}</small>
              <strong>{diaDelMes(f)}</strong>
              <span className="tira-marca">{m?.evento ? <Sparkles size={11} /> : null}{m?.reservas ? m.reservas : ''}</span>
            </button>
          )
        })}
      </div>
      <h2 className="fecha-titulo">{fecha === h ? 'Hoy · ' : ''}{fechaLarga(fecha)}</h2>
      {desdeCache && en && <p className="aviso">Sin señal: datos de {hace(en)}</p>}

      {datos?.evento ? (
        <section className="tarjeta evento">
          <div className="fila-titulo">
            <div className="crece">
              <strong><PartyPopper size={16} /> {datos.evento.nombre}</strong>
              <small className="tenue">
                {datos.evento.hora ? `Desde las ${horaCorta(datos.evento.hora)}` : 'Hora por definir'}
                {datos.evento.cobra_cover ? ` · cover ${pesos(datos.evento.cover)}` : ' · sin cover'}
              </small>
            </div>
            {!esMesero && <button className="icono" onClick={() => setHoja({ tipo: 'evento', dato: datos.evento })} aria-label="Editar evento"><Pencil size={18} /></button>}
          </div>
          {datos.evento.descripcion && <p className="evento-desc">{datos.evento.descripcion}</p>}
          {datos.covers && !esMesero && <p className="tenue">Covers vendidos: <b>{datos.covers.cantidad}</b> · {pesos(datos.covers.total)}</p>}
        </section>
      ) : datos && !esMesero && (
        <button className="boton crece evento-nuevo" onClick={() => setHoja({ tipo: 'evento', dato: { nuevo: true, fecha } })}>
          <PartyPopper size={16} /> Crear evento este día
        </button>
      )}

      {datos && (
        <section className="tarjeta periodo">
          <div><small>Reservas</small><strong>{activas.length}</strong></div>
          <div><small>Personas</small><strong>{activas.reduce((a, r) => a + (r.personas || 0), 0)}</strong></div>
          <div><small>Mínimos</small><strong>{pesosCorto(activas.reduce((a, r) => a + r.consumo_minimo, 0))}</strong></div>
          {!esMesero && <div><small>Anticipos</small><strong className="positivo">{pesosCorto(activas.reduce((a, r) => a + r.anticipo, 0))}</strong></div>}
        </section>
      )}

      {zonas.length === 0 && mesas && <p className="tenue">Este negocio no tiene mesas. Yoni las crea en Más → Menú y mesas; igual puedes anotar reservas sin mesa.</p>}
      {zonas.map(g => (
        <section key={g.zona?.id || 'otras'} className="tarjeta">
          <h3>{g.zona ? g.zona.nombre : 'Otras mesas'}{g.zona?.consumo_minimo > 0 ? ` · mínimo ${pesosCorto(g.zona.consumo_minimo)}` : ''}</h3>
          <div className="mesas">
            {g.mesas.map(m => {
              const r = porMesa.get(m.id)
              return (
                <button key={m.id} className={`mesa ${r ? 'reservada ' + r.estado : ''}`} style={{ '--zona': g.zona?.color || '#8fcdf3' }}
                  onClick={() => setHoja({ tipo: 'reserva', dato: r || { nuevo: true, mesa_id: m.id, consumo_minimo: g.zona?.consumo_minimo || 0 } })}>
                  <strong>{m.nombre}</strong>
                  <small>{r ? r.cliente_nombre.split(' ')[0] : 'libre'}</small>
                </button>
              )
            })}
          </div>
        </section>
      ))}

      {reservas.length > 0 && <h3 className="titulo-seccion">Lista de la noche</h3>}
      {[...sinMesa, ...reservas.filter(r => r.mesa_id && activa(r)), ...reservas.filter(r => !activa(r))].map(r => (
        <button key={r.id} className={`tarjeta reserva ${activa(r) ? '' : 'anulado-suave'}`} onClick={() => setHoja({ tipo: 'reserva', dato: r })}>
          <div className="crece">
            <strong>{r.cliente_nombre}</strong>
            <small className="tenue">
              {r.mesa ? `Mesa ${r.mesa}${r.zona ? ' · ' + r.zona : ''}` : 'Sin mesa'}
              {r.hora ? ` · ${horaCorta(r.hora)}` : ''}{r.personas ? ` · ${r.personas} pers.` : ''}
            </small>
            <small className="tenue">Mínimo {pesosCorto(r.consumo_minimo)}{r.anticipo > 0 ? ` · anticipo ${pesosCorto(r.anticipo)}` : ' · sin anticipo'}</small>
          </div>
          <span className={`etiqueta ${ESTADOS[r.estado][1]}`}>{ESTADOS[r.estado][0]}</span>
        </button>
      ))}
      {datos && reservas.length === 0 && <div className="vacio"><Users size={32} /><p>No hay reservas este día. Toca una mesa libre o el botón + para anotar una.</p></div>}

      <div className="fab-grupo">
        <button className="fab" onClick={() => setHoja({ tipo: 'reserva', dato: { nuevo: true } })} aria-label="Nueva reserva"><Plus /></button>
      </div>

      {hoja?.tipo === 'evento' && <EditarEvento evento={hoja.dato} negocioId={id} alCerrar={cerrar} alGuardar={guardado} />}
      {hoja?.tipo === 'reserva' && (
        <EditarReserva sinAnticipo={esMesero} reserva={hoja.dato} fecha={fecha} negocio={negocio} mesas={mesas} ocupadas={porMesa} evento={datos?.evento}
          alCerrar={cerrar} alGuardar={guardado}
          alAbrirCuenta={cuentaId => navegar(`/caja/cuenta/${cuentaId}?negocio=${id}`)} />
      )}
    </>
  )
}

function EditarEvento({ evento, negocioId, alCerrar, alGuardar }) {
  const [f, setF] = useState({
    nombre: evento.nombre || '', fecha: evento.fecha, hora: evento.hora || '21:00', descripcion: evento.descripcion || '',
    cobra_cover: evento.cobra_cover ?? false, cover: evento.cover || 0,
  })
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  async function guardar() {
    if (!f.nombre.trim()) return alert('Ponle nombre al evento')
    try {
      if (evento.nuevo) await pedir('POST', '/eventos', { ...f, negocio_id: negocioId })
      else await pedir('PUT', `/eventos/${evento.id}`, f)
      alGuardar()
    } catch (e) { avisar(e) }
  }
  async function quitar() {
    if (!confirm('¿Quitar este evento? Las reservas de ese día se conservan.')) return
    await pedir('PUT', `/eventos/${evento.id}`, { activo: false }).then(alGuardar).catch(avisar)
  }
  return (
    <Hoja titulo={evento.nuevo ? 'Nuevo evento' : 'Editar evento'} alCerrar={alCerrar}>
      <Campo etiqueta="Nombre"><input className="campo" value={f.nombre} onChange={set('nombre')} placeholder="Ej. Noche de salsa, Fiesta de fin de año" /></Campo>
      <div className="fila">
        <Campo etiqueta="Día"><input className="campo" type="date" value={f.fecha} onChange={set('fecha')} /></Campo>
        <Campo etiqueta="Desde"><input className="campo" type="time" value={f.hora} onChange={set('hora')} /></Campo>
      </div>
      <Campo etiqueta="Descripción"><input className="campo" value={f.descripcion} onChange={set('descripcion')} placeholder="Opcional: DJ, artista, dress code…" /></Campo>
      <label className="interruptor">
        <input type="checkbox" checked={f.cobra_cover} onChange={e => setF(x => ({ ...x, cobra_cover: e.target.checked }))} />
        Se cobra cover en la entrada
      </label>
      {f.cobra_cover && (
        <Campo etiqueta="Valor del cover">
          <input className="campo" inputMode="numeric" value={conPuntos(f.cover)} onChange={e => setF(x => ({ ...x, cover: aNumero(e.target.value) }))} placeholder="$ 0" />
        </Campo>
      )}
      <small className="tenue">El evento sale en el menú QR de las mesas ese día{f.cobra_cover ? ', y en la caja aparece el botón Cover para venderlo' : ''}.</small>
      <button className="boton primario grande" onClick={guardar}>{evento.nuevo ? 'Crear evento' : 'Guardar'}</button>
      {!evento.nuevo && <button className="boton peligro" onClick={quitar}>Quitar evento</button>}
    </Hoja>
  )
}

function EditarReserva({ sinAnticipo, reserva, fecha, negocio, mesas, ocupadas, evento, alCerrar, alGuardar, alAbrirCuenta }) {
  const nueva = !!reserva.nuevo
  const { datos: cuentas } = useDatos(sinAnticipo ? null : '/cuentas')
  const [f, setF] = useState({
    cliente_nombre: reserva.cliente_nombre || '', cliente_telefono: reserva.cliente_telefono || '',
    personas: reserva.personas || '', hora: reserva.hora || '', mesa_id: reserva.mesa_id || null,
    consumo_minimo: reserva.consumo_minimo || 0, notas: reserva.notas || '', fecha: reserva.fecha || fecha,
  })
  const [anticipo, setAnticipo] = useState({ abierto: false, monto: 0, cuenta: null })
  const [enviando, setEnviando] = useState(false)
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const libres = (mesas?.mesas || []).filter(m => !ocupadas.has(m.id) || ocupadas.get(m.id).id === reserva.id)
  const zonaDe = m => mesas?.zonas.find(z => z.id === m.zona_id)
  // Efectivo o la cuenta de este negocio (Nequi la discoteca, Bancolombia el restaurante).
  const destinos = (cuentas || []).filter(c => c.tipo === 'efectivo' || (c.tipo !== 'datafono' && c.negocio_id === negocio?.id))

  function elegirMesa(m) {
    const z = zonaDe(m)
    setF(x => ({ ...x, mesa_id: x.mesa_id === m.id ? null : m.id,
      consumo_minimo: x.mesa_id !== m.id && z && (!x.consumo_minimo || nueva) ? z.consumo_minimo : x.consumo_minimo }))
  }
  async function guardar(extra = {}) {
    if (!f.cliente_nombre.trim()) return alert('Escribe el nombre del cliente')
    setEnviando(true)
    try {
      const cuerpo = { ...f, ...extra, personas: Number(f.personas) || null, consumo_minimo: Number(f.consumo_minimo) || 0 }
      if (nueva) await pedir('POST', '/reservas', { ...cuerpo, negocio_id: negocio.id })
      else await pedir('PUT', `/reservas/${reserva.id}`, cuerpo)
      alGuardar()
    } catch (e) { avisar(e) } finally { setEnviando(false) }
  }
  const cambiarEstado = estado => pedir('PUT', `/reservas/${reserva.id}`, { estado }).then(alGuardar).catch(avisar)
  async function llego() {
    setEnviando(true)
    try {
      const r = await pedir('POST', `/reservas/${reserva.id}/llegada`)
      alAbrirCuenta(r.cuenta_id)
    } catch (e) { avisar(e) } finally { setEnviando(false) }
  }
  async function registrarAnticipo() {
    if (!(anticipo.monto > 0)) return alert('Escribe el valor del anticipo')
    if (!anticipo.cuenta) return alert('Elige a qué cuenta llegó')
    setEnviando(true)
    try {
      await pedir('POST', `/reservas/${reserva.id}/anticipo`, { monto: anticipo.monto, cuenta_id: anticipo.cuenta })
      alGuardar()
    } catch (e) { avisar(e) } finally { setEnviando(false) }
  }
  function whatsapp() {
    const mesa = mesas?.mesas.find(m => m.id === f.mesa_id)
    const zona = mesa && zonaDe(mesa)
    const texto = [
      `Hola ${f.cliente_nombre.split(' ')[0]}, te confirmamos tu reserva en ${negocio.nombre}:`,
      `📅 ${fechaLarga(f.fecha)}${f.hora ? ` a las ${horaCorta(f.hora)}` : ''}${evento ? ` (${evento.nombre})` : ''}`,
      mesa ? `🪑 Mesa ${mesa.nombre}${zona ? ` · ${zona.nombre}` : ''}` : null,
      f.personas ? `👥 ${f.personas} personas` : null,
      Number(f.consumo_minimo) > 0 ? `💳 Consumo mínimo ${pesos(f.consumo_minimo)}` : null,
      reserva.anticipo > 0 ? `✅ Anticipo recibido ${pesos(reserva.anticipo)}` : null,
      '¡Te esperamos!',
    ].filter(Boolean).join('\n')
    window.open(`https://wa.me/${numeroWhatsapp(f.cliente_telefono)}?text=${encodeURIComponent(texto)}`, '_blank')
  }

  return (
    <Hoja titulo={nueva ? 'Nueva reserva' : reserva.cliente_nombre} alCerrar={alCerrar}>
      {!nueva && (
        <div className="chips">
          {Object.entries(ESTADOS).filter(([k]) => k !== 'llego').map(([k, [t]]) => (
            <button key={k} className={`chip ${reserva.estado === k ? 'activo' : ''}`} onClick={() => cambiarEstado(k)}>{t}</button>
          ))}
        </div>
      )}
      {!nueva && activa(reserva) && (
        <button className="boton exito grande" onClick={llego} disabled={enviando}>
          <DoorOpen size={18} /> {reserva.cuenta_id ? 'Ir a su cuenta' : 'Llegó: abrir su cuenta'}
        </button>
      )}
      <Campo etiqueta="Cliente"><input className="campo" value={f.cliente_nombre} onChange={set('cliente_nombre')} placeholder="Nombre" /></Campo>
      <div className="fila">
        <Campo etiqueta="Celular"><input className="campo" inputMode="tel" value={f.cliente_telefono} onChange={set('cliente_telefono')} placeholder="300 123 4567" /></Campo>
        <Campo etiqueta="Personas"><input className="campo" inputMode="numeric" value={f.personas} onChange={set('personas')} placeholder="0" /></Campo>
      </div>
      <div className="fila">
        <Campo etiqueta="Día"><input className="campo" type="date" value={f.fecha} onChange={set('fecha')} /></Campo>
        <Campo etiqueta="Llega a las"><input className="campo" type="time" value={f.hora} onChange={set('hora')} /></Campo>
      </div>
      <h3>Mesa</h3>
      <div className="chips">
        {libres.map(m => (
          <button key={m.id} className={`chip ${f.mesa_id === m.id ? 'activo' : ''}`} onClick={() => elegirMesa(m)}>
            {m.nombre}{zonaDe(m) ? ` · ${zonaDe(m).nombre}` : ''}
          </button>
        ))}
        {!libres.length && <small className="tenue">No hay mesas libres ese día.</small>}
      </div>
      <Campo etiqueta="Consumo mínimo" ayuda="Por defecto, el de la zona de la mesa.">
        <input className="campo" inputMode="numeric" value={conPuntos(f.consumo_minimo)} onChange={e => setF(x => ({ ...x, consumo_minimo: aNumero(e.target.value) }))} placeholder="$ 0" />
      </Campo>
      <Campo etiqueta="Notas"><input className="campo" value={f.notas} onChange={set('notas')} placeholder="Cumpleaños, botella reservada…" /></Campo>

      {!nueva && !sinAnticipo && (
        <section className="anticipo">
          <div className="fila-titulo">
            <span>Anticipo recibido</span>
            <strong className={reserva.anticipo > 0 ? 'positivo' : 'tenue'}>{pesos(reserva.anticipo)}</strong>
          </div>
          {!anticipo.abierto
            ? <button className="boton chico" onClick={() => setAnticipo(a => ({ ...a, abierto: true }))}><Wallet size={14} /> Registrar anticipo</button>
            : <>
                <input className="campo" inputMode="numeric" placeholder="Valor" value={conPuntos(anticipo.monto)}
                  onChange={e => setAnticipo(a => ({ ...a, monto: aNumero(e.target.value) }))} />
                <div className="chips">
                  {destinos.map(c => (
                    <button key={c.id} className={`chip cuenta ${anticipo.cuenta === c.id ? 'activo' : ''}`} style={{ '--color': c.color }}
                      onClick={() => setAnticipo(a => ({ ...a, cuenta: c.id }))}>{c.nombre}</button>
                  ))}
                </div>
                <small className="tenue">Entra a Finanzas y se descuenta al cobrar la cuenta de la mesa.</small>
                <button className="boton primario" onClick={registrarAnticipo} disabled={enviando}>Guardar anticipo</button>
              </>}
        </section>
      )}

      <button className="boton primario grande" onClick={() => guardar()} disabled={enviando}>{nueva ? 'Guardar reserva' : 'Guardar cambios'}</button>
      {f.cliente_telefono && (
        <div className="fila">
          <button className="boton whatsapp crece" onClick={whatsapp}><MessageCircle size={16} /> Confirmar por WhatsApp</button>
          <a className="boton" href={`tel:${f.cliente_telefono}`} aria-label="Llamar"><Phone size={16} /></a>
        </div>
      )}
    </Hoja>
  )
}
