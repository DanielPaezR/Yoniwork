// Agenda de Yoni: reuniones, eventos, pagos y pendientes en vista semanal
// (por defecto) o mensual. Se mueven arrastrando con el dedo (mantener
// presionado y soltar en otro día). También muestra lo que la app ya sabe:
// eventos de los negocios, pagos a proveedores y nómina. Funciona sin señal.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ChevronLeft, ChevronRight, Plus, Trash2, Check, BellRing, Repeat, MapPin, AlertTriangle, Hand, CalendarCheck, Sparkles, ListChecks, PenLine,
} from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import NuevoMovimiento from '../componentes/NuevoMovimiento'
import AnotarRapido from '../componentes/AnotarRapido'
import { VistaListas, ListaAbierta, EditarLista } from '../componentes/Listas'
import { aplicarListas, refLista, esDe, avance, sinVer } from '../servicios/listas'
import { Hoja, Campo } from '../componentes/InventarioHojas'
import { useDatos, usePendientes, escribir, uuid } from '../servicios/api'
import { useArrastre } from '../servicios/arrastre'
import { hoy, sumarDias, pesos, pesosCorto, aNumero, conPuntos } from '../utils/formato'
import { DIAS, rangoDe, diasDe, diaSemana, diaDelMes, nombreMes, horaCorta } from '../servicios/personal'
import {
  TIPOS, ORDEN_TIPOS, tipoDe, RECORDAR, refDe, aplicarAgenda, ordenar, horario, diaBonito, faltaPara, cruces,
  minutos, ahoraMin,
} from '../servicios/agenda'

const guardado = (k, d) => { try { return localStorage.getItem(k) || d } catch { return d } }

export default function Agenda() {
  const h = hoy()
  const navegar = useNavigate()
  const [params] = useSearchParams()
  const pedida = /^\d{4}-\d{2}-\d{2}$/.test(params.get('fecha') || '') ? params.get('fecha') : null
  const listaPedida = params.get('lista')
  const [vista, setVistaEstado] = useState(() => (listaPedida ? 'listas' : guardado('agenda_vista', 'semana')))
  const [ancla, setAncla] = useState(pedida || h)
  // En "Listas" el calendario sigue cargando la semana (para los enlaces y lo próximo).
  const enListas = vista === 'listas'
  const [desde, hasta] = rangoDe(enListas ? 'semana' : vista, enListas ? h : ancla)
  const { datos, recargar, desdeCache, en } = useDatos(`/agenda?desde=${desde}&hasta=${hasta}`)
  const { datos: negocios } = useDatos('/negocios')
  const { datos: datosListas, recargar: recargarListas } = useDatos('/listas')
  const [listaAbierta, setListaAbierta] = useState(listaPedida)
  // Si llega una notificación con ?lista= estando ya en la agenda, abre esa lista.
  useEffect(() => { if (listaPedida) { setVistaEstado('listas'); setListaAbierta(listaPedida) } }, [listaPedida])
  // Accesos directos del ícono: ?nuevo=1, ?nueva=lista, ?vista=listas
  useEffect(() => {
    if (params.get('vista') === 'listas' || params.get('nueva') === 'lista') setVistaEstado('listas')
    if (params.get('nueva') === 'lista') setEditandoLista({})
    if (params.get('nuevo') === '1') setEditando({ nuevo: true, fecha: h, tipo: 'reunion' })
    if (params.get('anotar') === '1') setAnotando(true)
  }, [params])
  const [anotando, setAnotando] = useState(false)
  const [listo, setListo] = useState(null)
  const [editandoLista, setEditandoLista] = useState(null)
  // Para enlazar una lista a algo de la agenda: lo de los próximos 3 meses.
  const { datos: futuro } = useDatos(editandoLista ? `/agenda?desde=${h}&hasta=${sumarDias(h, 90)}` : null)
  const pendientes = usePendientes()
  const [locales, setLocales] = useState([])
  const [filtro, setFiltro] = useState(null)
  const [editando, setEditando] = useState(null)
  const [diaAbierto, setDiaAbierto] = useState(null)
  const [verAtrasados, setVerAtrasados] = useState(false)
  const [pagar, setPagar] = useState(null)
  const [, setReloj] = useState(0)

  // La línea de "ahora" y el "en 20 min" se actualizan solos.
  useEffect(() => { const t = setInterval(() => setReloj(x => x + 1), 60000); return () => clearInterval(t) }, [])

  const setVista = v => { setVistaEstado(v); try { localStorage.setItem('agenda_vista', v) } catch {} }
  const ops = useMemo(() => [...pendientes, ...locales], [pendientes, locales])
  const propios = useMemo(() => aplicarAgenda(datos?.compromisos, ops) || [], [datos, ops])
  const todos = useMemo(() => [...propios, ...(datos?.automaticos || [])], [propios, datos])
  const visibles = useMemo(() => (filtro ? todos.filter(c => c.tipo === filtro) : todos), [todos, filtro])
  const porDia = useMemo(() => {
    const m = new Map()
    for (const c of visibles) { if (!m.has(c.fecha)) m.set(c.fecha, []); m.get(c.fecha).push(c) }
    for (const l of m.values()) l.sort(ordenar)
    return m
  }, [visibles])
  const atrasados = useMemo(() => {
    const l = aplicarAgenda(datos?.atrasados, ops) || []
    return l.filter(c => !c.hecho && c.fecha < h)
  }, [datos, ops, h])
  const listas = useMemo(() => aplicarListas(datosListas, ops) || [], [datosListas, ops])
  const listaDe = c => listas.find(l => esDe(l, c))
  const abierta = listaAbierta && listas.find(l => refLista(l) === listaAbierta || String(l.id) === listaAbierta)
  const proximos = useMemo(() => {
    const vistos = new Set()
    return [...(aplicarAgenda(futuro?.compromisos, ops) || []), ...propios]
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || ordenar(a, b))
      // De lo que se repite, solo la próxima vez.
      .filter(c => { const k = c.serie_uuid || refDe(c); return c.fecha >= h && !c.hecho && !vistos.has(k) && vistos.add(k) })
      .slice(0, 8)
  }, [futuro, propios, ops, h])
  const nombreNegocio = id => (negocios || []).find(n => n.id === id)?.nombre

  async function enviar(ruta, cuerpo, metodo, descripcion) {
    const op = { ruta, metodo, cuerpo: { ...cuerpo, client_uuid: cuerpo.client_uuid || uuid() }, creado: Date.now() }
    setLocales(l => [...l, op])
    try {
      await escribir(ruta, op.cuerpo, { metodo, descripcion })
      await (ruta.startsWith('/listas') ? recargarListas() : recargar())
    } catch (e) {
      alert(e.message)
    } finally {
      setLocales(l => l.filter(x => x !== op))
    }
  }
  const crear = f => enviar('/agenda', f, 'POST', `Agenda: ${f.titulo}`)
  function guardarLista(cuerpo) {
    const e = editandoLista
    setEditandoLista(null)
    if (e.l) return enviar(`/listas/${refLista(e.l)}`, cuerpo, 'PATCH', `Lista: ${cuerpo.titulo}`)
    const id = uuid()
    enviar('/listas', { ...cuerpo, client_uuid: id }, 'POST', `Nueva lista: ${cuerpo.titulo}`)
    setListaAbierta(id)
  }
  // Desde un compromiso: abre su lista o crea una enlazada a él.
  function listaDelCompromiso(c) {
    const l = listaDe(c)
    if (l) return setListaAbierta(refLista(l))
    const id = uuid()
    enviar('/listas', { titulo: c.titulo, emoji: tipoDe(c.tipo).emoji, compromiso_ref: refDe(c), client_uuid: id }, 'POST', `Nueva lista: ${c.titulo}`)
    setListaAbierta(id)
  }
  const cambiar = (c, cambios, texto) => enviar(`/agenda/${refDe(c)}`, cambios, 'PATCH', texto || `Agenda: cambio en "${c.titulo}"`)
  const quitar = (c, siguientes) => enviar(`/agenda/${refDe(c)}/quitar`, { siguientes: !!siguientes }, 'POST', `Agenda: quitar "${c.titulo}"`)
  function marcarHecho(c) {
    const hecho = !c.hecho
    cambiar(c, { hecho }, `Agenda: "${c.titulo}" ${hecho ? (c.tipo === 'pago' ? 'pagado' : 'hecho') : 'pendiente otra vez'}`)
    if (hecho) navigator.vibrate?.(15)
    if (hecho && c.tipo === 'pago' && Number(c.monto) > 0 && confirm(`¿Registro el gasto de ${pesos(c.monto)} en Finanzas?`)) {
      setPagar({ monto: Number(c.monto), negocio_id: c.negocio_id ?? null, titulo: c.titulo })
    }
  }
  const abrir = c => (c.auto ? navegar(c.url) : setEditando(c))

  const { fantasma, tomar, fueArrastre } = useArrastre((c, destino) => {
    if (destino === '__quitar') {
      if (confirm(`¿Quitar "${c.titulo}" de la agenda?`)) quitar(c)
    } else if (destino !== c.fecha) {
      cambiar(c, { fecha: destino }, `Agenda: mover "${c.titulo}" al ${diaDelMes(destino)} de ${nombreMes(destino)}`)
    }
  })

  const mover = n => setAncla(a => (vista === 'semana' ? sumarDias(a, 7 * n) : (() => {
    const d = new Date(a.slice(0, 8) + '15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10)
  })()))
  const titulo = vista === 'semana'
    ? `${diaDelMes(desde)} ${desde.slice(5, 7) !== hasta.slice(5, 7) ? nombreMes(desde).slice(0, 3) + ' ' : ''}– ${diaDelMes(hasta)} ${nombreMes(hasta).slice(0, 3)}`
    : `${nombreMes(ancla)} ${ancla.slice(0, 4)}`
  const enVista = c => (vista === 'semana' || c.fecha.slice(0, 7) === ancla.slice(0, 7))

  // Cuántos hay de cada tipo en lo que se ve (y cuánta plata en pagos).
  const resumen = useMemo(() => {
    const r = Object.fromEntries(ORDEN_TIPOS.map(t => [t, { n: 0, plata: 0 }]))
    for (const c of todos) {
      if (!enVista(c) || !r[c.tipo]) continue
      r[c.tipo].n++
      if (c.tipo === 'pago' && !c.hecho) r[c.tipo].plata += Number(c.monto) || 0
    }
    return r
  }, [todos, vista, ancla])

  // Lo próximo que viene (hoy o mañana).
  const proximo = useMemo(() => {
    const ahora = ahoraMin(), man = sumarDias(h, 1)
    return todos.filter(c => !c.hecho && (c.fecha === man || (c.fecha === h && (minutos(c.hora_inicio) ?? 1e9) >= ahora - 10)))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || ordenar(a, b))
      .find(c => c.hora_inicio || c.fecha === man) || null
  }, [todos, h])

  const tarjeta = (c, compacta) => {
    const t = tipoDe(c.tipo)
    const marcable = !c.auto && (c.tipo === 'pendiente' || c.tipo === 'pago')
    const falta = !c.hecho && faltaPara(c)
    const extra = [c.monto && pesos(c.monto), !c.auto && c.negocio_id && nombreNegocio(c.negocio_id) !== c.lugar && nombreNegocio(c.negocio_id), c.detalle].filter(Boolean)
    return (
      <div key={refDe(c)} role="button" tabIndex={0}
        className={`ag-tarjeta ${c.hecho ? 'hecho' : ''} ${c.auto ? 'auto' : ''} ${c.pendiente ? 'por-enviar' : ''} ${compacta ? 'compacta' : ''}`}
        style={{ '--color': t.color }}
        {...(c.auto ? {} : tomar(c, `${t.emoji} ${c.titulo}`, t.color))}
        onClick={() => !fueArrastre() && abrir(c)}>
        {marcable
          ? <button className="ag-check" onClick={e => { e.stopPropagation(); marcarHecho(c) }}
              aria-label={c.hecho ? 'Marcar como no hecho' : c.tipo === 'pago' ? 'Marcar pagado' : 'Marcar hecho'}>
              {c.hecho && <Check size={15} strokeWidth={3} />}
            </button>
          : <span className="ag-emoji">{t.emoji}</span>}
        <div className="ag-cuerpo">
          <div className="ag-hora">
            <span>{horario(c)}</span>
            {falta && <b className="ag-falta">{falta}</b>}
          </div>
          <strong>{c.titulo}</strong>
          {c.lugar && <small><MapPin size={11} /> {c.lugar}</small>}
          {extra.length > 0 && <small>{extra.join(' · ')}</small>}
        </div>
        <div className="ag-marcas">
          {c.auto && <span className="ag-auto">app</span>}
          {c.recordar_min != null && !c.hecho && !c.auto && <BellRing size={13} />}
          {c.serie_uuid && <Repeat size={13} />}
          {(() => {
            const l = listaDe(c)
            if (!l) return null
            const a = avance(l)
            return (
              <button className={`ag-lista ${a.completa ? 'completa' : ''}`} onClick={e => { e.stopPropagation(); setListaAbierta(refLista(l)) }}
                aria-label={`Lista: ${a.hechas} de ${a.total}`}>
                <ListChecks size={12} /> {a.hechas}/{a.total}
              </button>
            )
          })()}
        </div>
      </div>
    )
  }

  // Lista de un día; hoy lleva la línea de "ahora" entre lo que pasó y lo que viene.
  const listaDia = (f, lista) => {
    if (f !== h) return lista.map(c => tarjeta(c))
    const ahora = ahoraMin()
    const i = lista.findIndex(c => c.hora_inicio && minutos(c.hora_inicio) > ahora)
    const linea = <div key="ahora" className="ag-ahora"><span>{horaCorta(`${Math.floor(ahora / 60)}:${ahora % 60}`)}</span></div>
    const pos = i === -1 ? lista.length : i
    return [...lista.slice(0, pos).map(c => tarjeta(c)), linea, ...lista.slice(pos).map(c => tarjeta(c))]
  }

  const nuevo = (fecha, tipo) => setEditando({ nuevo: true, fecha: fecha || (h >= desde && h <= hasta ? h : desde), tipo: tipo || filtro || 'reunion' })
  const nada = visibles.filter(enVista).length === 0

  return (
    <>
      <Cabecera titulo="Agenda" ayuda="agenda" />

      {atrasados.length > 0 && (
        <section className="ag-atrasados">
          <button className="ag-atrasados-cab" onClick={() => setVerAtrasados(v => !v)}>
            <AlertTriangle size={18} />
            <span className="crece">{atrasados.length === 1 ? '1 cosa quedó atrasada' : `${atrasados.length} cosas quedaron atrasadas`}</span>
            <small>{verAtrasados ? 'Ocultar' : 'Ver'}</small>
          </button>
          {verAtrasados && atrasados.map(c => (
            <div key={refDe(c)} className="ag-atrasado">
              <span>{tipoDe(c.tipo).emoji}</span>
              <div className="crece">
                <strong>{c.titulo}</strong>
                <small>{diaBonito(c.fecha)}{c.monto ? ` · ${pesos(c.monto)}` : ''}</small>
              </div>
              {c.auto
                ? <button className="boton chico" onClick={() => navegar(c.url)}>Ver</button>
                : <>
                    <button className="boton chico" onClick={() => cambiar(c, { fecha: h }, `Agenda: "${c.titulo}" pasa a hoy`)}>A hoy</button>
                    <button className="boton chico primario" onClick={() => marcarHecho(c)}>{c.tipo === 'pago' ? 'Pagado' : 'Hecho'}</button>
                  </>}
            </div>
          ))}
        </section>
      )}

      {proximo && (
        <button className="ag-proximo" style={{ '--color': tipoDe(proximo.tipo).color }} onClick={() => abrir(proximo)}>
          <span className="ag-proximo-emoji">{tipoDe(proximo.tipo).emoji}</span>
          <div className="crece">
            <small>Lo próximo · {faltaPara(proximo) || diaBonito(proximo.fecha)}{proximo.hora_inicio ? ` · ${horaCorta(proximo.hora_inicio)}` : ''}</small>
            <strong>{proximo.titulo}</strong>
            {proximo.lugar && <small><MapPin size={11} /> {proximo.lugar}</small>}
          </div>
          <ChevronRight size={18} />
        </button>
      )}

      <div className="crono-barra">
        <div className="segmentos crono-vistas">
          <button className={`segmento ${vista === 'semana' ? 'activo' : ''}`} onClick={() => setVista('semana')}>Semana</button>
          <button className={`segmento ${vista === 'mes' ? 'activo' : ''}`} onClick={() => setVista('mes')}>Mes</button>
          <button className={`segmento ${enListas ? 'activo' : ''}`} onClick={() => setVista('listas')}>
            Listas{(() => {
              const nuevos = listas.reduce((n, l) => n + sinVer(l), 0)
              if (nuevos) return <b className="segmento-n nuevos" aria-label={`${nuevos} pedidos nuevos`}>🙋{nuevos}</b>
              const n = listas.filter(l => !l.archivada && avance(l).faltan > 0).length
              return n > 0 && <b className="segmento-n">{n}</b>
            })()}
          </button>
        </div>
        {!enListas && <div className="crono-nav">
          <button className="icono" onClick={() => mover(-1)} aria-label="Anterior"><ChevronLeft size={20} /></button>
          <strong>{titulo}</strong>
          <button className="icono" onClick={() => mover(1)} aria-label="Siguiente"><ChevronRight size={20} /></button>
          {!(h >= desde && h <= hasta) && <button className="chip" onClick={() => setAncla(h)}>Hoy</button>}
        </div>}
      </div>
      {desdeCache && en && <p className="aviso">Sin señal: los cambios se guardan en el celular y se envían al volver.</p>}

      {enListas ? (
        <VistaListas listas={listas} alAbrir={setListaAbierta} alNueva={() => setEditandoLista({})} />
      ) : <>
      <div className="ag-resumen desplazable">
        {ORDEN_TIPOS.filter(t => resumen[t].n > 0 || filtro === t).map(t => (
          <button key={t} className={`ag-pildora ${filtro === t ? 'activo' : ''}`} style={{ '--color': TIPOS[t].color }}
            onClick={() => setFiltro(f => (f === t ? null : t))}>
            {TIPOS[t].emoji} <b>{resumen[t].n}</b> {resumen[t].n === 1 ? TIPOS[t].nombre.toLowerCase() : plural(t)}
            {t === 'pago' && resumen.pago.plata > 0 && <small>{pesosCorto(resumen.pago.plata)}</small>}
          </button>
        ))}
        {filtro && <button className="ag-pildora quitar" onClick={() => setFiltro(null)}>Ver todo</button>}
      </div>
      {!nada && <small className="tenue ag-pista"><Hand size={12} /> Mantén presionado y arrastra para cambiar de día</small>}

      {vista === 'semana' ? (
        <div className="semana agenda">
          {diasDe(desde, hasta).map((f, i) => {
            const lista = porDia.get(f) || []
            return (
              <div key={f} data-soltar={f}
                className={`dia ${f === h ? 'hoy' : ''} ${f < h ? 'pasado' : ''} ${f === pedida ? 'resaltado' : ''} ${fantasma?.sobre === f ? 'sobre' : ''}`}>
                <div className="dia-nombre"><small>{DIAS[i]}</small><strong>{diaDelMes(f)}</strong></div>
                <div className="dia-turnos">
                  {listaDia(f, lista)}
                  {!lista.length && f !== h && <span className="dia-vacio">Libre</span>}
                </div>
                <button className="dia-mas" onClick={() => nuevo(f)} aria-label={`Agregar el ${diaBonito(f)}`}><Plus size={16} /></button>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="mes agenda-mes">
          {DIAS.map(d => <div key={d} className="mes-cab">{d}</div>)}
          {diasDe(desde, hasta).map(f => {
            const lista = porDia.get(f) || []
            const fuera = f.slice(0, 7) !== ancla.slice(0, 7)
            return (
              <div key={f} data-soltar={f} style={{ '--carga': Math.min(lista.length, 4) / 4 }}
                className={`mes-dia ${fuera ? 'fuera' : ''} ${f === h ? 'hoy' : ''} ${f === pedida ? 'resaltado' : ''} ${lista.length ? 'ocupado' : ''} ${fantasma?.sobre === f ? 'sobre' : ''}`}
                onClick={() => { if (!fueArrastre()) setDiaAbierto(f) }}>
                <span className="mes-num">{diaDelMes(f)}</span>
                {lista.slice(0, 3).map(c => {
                  const t = tipoDe(c.tipo)
                  return (
                    <span key={refDe(c)} className={`ag-barra ${c.hecho ? 'hecho' : ''} ${c.auto ? 'auto' : ''}`} style={{ '--color': t.color }}
                      {...(c.auto ? {} : tomar(c, `${t.emoji} ${c.titulo}`, t.color))}>
                      {c.titulo}
                    </span>
                  )
                })}
                {lista.length > 3 && <small className="ag-mas">+{lista.length - 3}</small>}
              </div>
            )
          })}
        </div>
      )}

      {nada && datos && (
        <div className="vacio ag-vacio">
          <CalendarCheck size={34} />
          <p><b>{filtro ? `Sin ${plural(filtro)} ${vista === 'semana' ? 'esta semana' : 'este mes'}` : vista === 'semana' ? 'Semana libre' : 'Mes libre'}</b><br />
            Toca <b>+</b> para agregar una reunión, un evento, un pago o un pendiente.</p>
        </div>
      )}
      </>}
      <div style={{ height: 90 }} />

      {!fantasma && (
        <div className="fab-grupo">
          <button className="fab secundario" onClick={() => setAnotando(true)} aria-label="Anotar rápido"><PenLine size={22} /></button>
          <button className="fab" onClick={() => (enListas ? setEditandoLista({}) : nuevo())} aria-label={enListas ? 'Nueva lista' : 'Agregar a la agenda'}><Plus size={28} /></button>
        </div>
      )}

      {fantasma && (
        <>
          <div className="arrastre-fantasma" style={{ left: fantasma.x, top: fantasma.y, '--color': fantasma.color }}>
            {fantasma.etiqueta}
            {fantasma.sobre && fantasma.sobre !== '__quitar' && <small> → {DIAS[diaSemana(fantasma.sobre) - 1]} {diaDelMes(fantasma.sobre)}</small>}
          </div>
          <div data-soltar="__quitar" className={`zona-quitar ${fantasma.sobre === '__quitar' ? 'sobre' : ''}`}>
            <Trash2 size={18} /> Suelta aquí para quitarlo
          </div>
        </>
      )}

      {diaAbierto && (
        <Hoja titulo={`${diaBonito(diaAbierto)}${diaBonito(diaAbierto).match(/\d/) ? '' : ` · ${diaDelMes(diaAbierto)} ${nombreMes(diaAbierto).slice(0, 3)}`}`} alCerrar={() => setDiaAbierto(null)}>
          <div className="ag-dia-lista">
            {(porDia.get(diaAbierto) || []).map(c => tarjeta(c))}
            {!(porDia.get(diaAbierto) || []).length && <p className="tenue">Nada para este día.</p>}
          </div>
          <button className="boton primario grande" onClick={() => { const f = diaAbierto; setDiaAbierto(null); nuevo(f) }}>
            <Plus size={18} /> Agregar aquí
          </button>
        </Hoja>
      )}

      {abierta && !editandoLista && (
        <ListaAbierta l={abierta} enviar={enviar} alCerrar={() => setListaAbierta(null)}
          alEditar={() => setEditandoLista({ l: abierta })} alCopiar={() => setEditandoLista({ copiaDe: abierta })}
          alQuitar={() => { setListaAbierta(null); enviar(`/listas/${refLista(abierta)}/quitar`, {}, 'POST', `Borrar lista: ${abierta.titulo}`) }} />
      )}
      {editandoLista && (
        <EditarLista l={editandoLista.l} copiaDe={editandoLista.copiaDe} listas={listas} proximos={proximos}
          alCerrar={() => setEditandoLista(null)} alGuardar={guardarLista} />
      )}

      {editando && (
        <EditarCompromiso c={editando} todos={todos} negocios={negocios || []}
          lista={!editando.nuevo && !editando.auto ? listaDe(editando) || null : undefined}
          alLista={() => { const c = editando; setEditando(null); listaDelCompromiso(c) }}
          alCerrar={() => setEditando(null)}
          alGuardar={cuerpo => {
            setEditando(null)
            if (editando.nuevo) crear(cuerpo)
            else if (Object.keys(cuerpo).length) cambiar(editando, cuerpo)
          }}
          alHecho={() => { setEditando(null); marcarHecho(editando) }}
          alQuitar={siguientes => { setEditando(null); quitar(editando, siguientes) }} />
      )}

      {anotando && (
        <AnotarRapido enviar={enviar} listas={listas} destinoInicial={enListas && abierta ? refLista(abierta) : undefined}
          alCerrar={() => setAnotando(false)} alGuardado={setListo} />
      )}
      {listo && <div key={listo} className="aviso-listo" onAnimationEnd={() => setListo(null)}>✓ {listo}</div>}

      {pagar && (
        <NuevoMovimiento tipoInicial="egreso" montoInicial={pagar.monto} negocioInicial={pagar.negocio_id} descripcionInicial={pagar.titulo}
          alCerrar={() => setPagar(null)} />
      )}
    </>
  )
}

const plural = t => ({ reunion: 'reuniones', evento: 'eventos', pago: 'pagos', pendiente: 'pendientes', otro: 'otros' }[t])

const EJEMPLOS = {
  reunion: 'Ej: Reunión con el contador',
  evento: 'Ej: Matrimonio de los Gómez',
  pago: 'Ej: Arriendo del local',
  pendiente: 'Ej: Llamar al proveedor de hielo',
  otro: 'Ej: Recoger el sonido',
}

// ---------- hoja para crear o cambiar un compromiso ----------
function EditarCompromiso({ c, todos, negocios, lista, alLista, alCerrar, alGuardar, alHecho, alQuitar }) {
  const h = hoy()
  const [f, setF] = useState(() => ({
    tipo: c.tipo || 'reunion',
    titulo: c.titulo || '',
    fecha: c.fecha || h,
    todoDia: c.nuevo ? (c.tipo === 'pago' || c.tipo === 'pendiente') : !c.hora_inicio,
    hora_inicio: c.hora_inicio || '',
    hora_fin: c.hora_fin || '',
    lugar: c.lugar || '',
    monto: Number(c.monto) || 0,
    negocio_id: c.negocio_id ?? null,
    recordar_min: c.nuevo ? (c.tipo === 'pago' ? 1440 : 60) : c.recordar_min ?? null,
    repetir: null,
    notas: c.notas || '',
  }))
  const [error, setError] = useState('')
  const [quitando, setQuitando] = useState(false)
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const elegirTipo = t => setF(x => ({
    ...x, tipo: t,
    // Pagos y pendientes suelen ser "para ese día"; reuniones y eventos tienen hora.
    ...(c.nuevo ? { todoDia: t === 'pago' || t === 'pendiente', recordar_min: t === 'pago' ? 1440 : x.recordar_min ?? 60 } : {}),
  }))
  const cambiarInicio = e => {
    const v = e.target.value
    setF(x => {
      // Si no ha puesto hasta qué hora, se sugiere una hora después.
      let fin = x.hora_fin
      if (v && (!fin || (x.hora_inicio && minutos(fin) - minutos(x.hora_inicio) === 60))) {
        const m = (minutos(v) + 60) % 1440
        fin = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
      }
      return { ...x, hora_inicio: v, hora_fin: fin }
    })
  }

  const conHora = !f.todoDia && f.hora_inicio
  const choques = cruces({ fecha: f.fecha, hora_inicio: conHora ? f.hora_inicio : null, hora_fin: conHora ? f.hora_fin : null, ref: c.nuevo ? null : refDe(c) }, todos)
  const t = TIPOS[f.tipo]

  function guardar() {
    setError('')
    if (!f.titulo.trim()) return setError('Escribe qué es')
    if (!f.fecha) return setError('Elige la fecha')
    if (!f.todoDia && !f.hora_inicio) return setError('Pon la hora o marca "Todo el día"')
    const cuerpo = {
      tipo: f.tipo, titulo: f.titulo.trim(), fecha: f.fecha,
      hora_inicio: f.todoDia ? null : f.hora_inicio, hora_fin: f.todoDia ? null : (f.hora_fin || null),
      lugar: f.lugar.trim() || null, monto: f.tipo === 'pago' && f.monto ? f.monto : null,
      negocio_id: f.negocio_id, recordar_min: f.recordar_min, notas: f.notas.trim() || null,
    }
    if (c.nuevo) return alGuardar({ ...cuerpo, ...(f.repetir ? { repetir: f.repetir } : {}) })
    const cambios = {}
    for (const [k, v] of Object.entries(cuerpo)) {
      const antes = k === 'monto' ? (c.monto == null ? null : Number(c.monto)) : c[k] ?? null
      if (v !== antes) cambios[k] = v
    }
    alGuardar(cambios)
  }

  return (
    <Hoja titulo={c.nuevo ? 'Agregar a la agenda' : `${t.emoji} ${c.titulo}`} alCerrar={alCerrar}>
      <div className="ag-tipos">
        {ORDEN_TIPOS.map(k => (
          <button key={k} className={`ag-tipo ${f.tipo === k ? 'activo' : ''}`} style={{ '--color': TIPOS[k].color }} onClick={() => elegirTipo(k)}>
            <span>{TIPOS[k].emoji}</span>{TIPOS[k].nombre}
          </button>
        ))}
      </div>

      <Campo etiqueta="Qué es">
        <input className="campo" value={f.titulo} onChange={set('titulo')} placeholder={EJEMPLOS[f.tipo]} maxLength={120} />
      </Campo>

      <Campo etiqueta="Día">
        <div className="ag-fechas">
          <button className={`chip ${f.fecha === h ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, fecha: h }))}>Hoy</button>
          <button className={`chip ${f.fecha === sumarDias(h, 1) ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, fecha: sumarDias(h, 1) }))}>Mañana</button>
          <input className="campo" type="date" value={f.fecha} onChange={set('fecha')} />
        </div>
        <small className="tenue">{diaBonito(f.fecha)}{diaBonito(f.fecha).match(/\d/) ? '' : ` · ${diaDelMes(f.fecha)} de ${nombreMes(f.fecha)}`}</small>
      </Campo>

      <label className="ag-interruptor">
        <input type="checkbox" checked={f.todoDia} onChange={e => setF(x => ({ ...x, todoDia: e.target.checked }))} />
        <span>Todo el día (sin hora)</span>
      </label>
      {!f.todoDia && (
        <div className="fila">
          <Campo etiqueta="Desde"><input className="campo" type="time" value={f.hora_inicio} onChange={cambiarInicio} /></Campo>
          <Campo etiqueta="Hasta"><input className="campo" type="time" value={f.hora_fin} onChange={set('hora_fin')} /></Campo>
        </div>
      )}
      {choques.length > 0 && (
        <p className="aviso"><AlertTriangle size={14} /> A esa hora ya tienes: {choques.map(x => `${x.titulo} (${horario(x)})`).join(', ')}</p>
      )}

      {f.tipo === 'pago' && (
        <Campo etiqueta="Cuánto">
          <input className="campo" inputMode="numeric" value={f.monto ? '$ ' + conPuntos(f.monto) : ''} placeholder="$ 0"
            onChange={e => setF(x => ({ ...x, monto: aNumero(e.target.value) }))} />
        </Campo>
      )}

      {f.tipo !== 'pago' && f.tipo !== 'pendiente' && (
        <Campo etiqueta="Dónde">
          <input className="campo" value={f.lugar} onChange={set('lugar')} placeholder="Opcional: lugar o dirección" maxLength={160} />
        </Campo>
      )}

      {negocios.length > 0 && (
        <Campo etiqueta="De qué negocio">
          <div className="chips">
            <button className={`chip ${f.negocio_id == null ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, negocio_id: null }))}>Personal / general</button>
            {negocios.map(n => (
              <button key={n.id} className={`chip ${f.negocio_id === n.id ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, negocio_id: n.id }))}>{n.nombre}</button>
            ))}
          </div>
        </Campo>
      )}

      <Campo etiqueta={<><BellRing size={13} /> Recordarme</>}>
        <div className="chips">
          {RECORDAR.map(r => (
            <button key={r.texto} className={`chip ${f.recordar_min === r.min ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, recordar_min: r.min }))}>{r.texto}</button>
          ))}
        </div>
        {f.recordar_min != null && f.todoDia && <small className="tenue">Sin hora, se toma como las 8 a.m. de ese día.</small>}
      </Campo>

      {c.nuevo && (
        <Campo etiqueta={<><Repeat size={13} /> Repetir</>}>
          <div className="chips">
            {[[null, 'No'], ['semanal', 'Cada semana'], ['mensual', 'Cada mes']].map(([v, txt]) => (
              <button key={txt} className={`chip ${f.repetir === v ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, repetir: v }))}>{txt}</button>
            ))}
          </div>
          {f.repetir && <small className="tenue">Se agrega {f.repetir === 'semanal' ? 'las próximas 12 semanas' : 'los próximos 12 meses'}.</small>}
        </Campo>
      )}
      {!c.nuevo && c.serie_uuid && <small className="tenue"><Repeat size={12} /> Se repite. Los cambios solo aplican a este.</small>}

      <Campo etiqueta="Notas">
        <textarea className="campo" rows={2} value={f.notas} onChange={set('notas')} placeholder="Opcional: con quién, qué llevar, teléfono…" />
      </Campo>

      {error && <p className="error">{error}</p>}
      <button className="boton primario grande" onClick={guardar}>
        {c.nuevo ? <><Sparkles size={18} /> Agregar a la agenda</> : 'Guardar cambios'}
      </button>
      {lista !== undefined && (
        <button className="boton ag-boton-lista" onClick={alLista}>
          <ListChecks size={17} />
          {lista ? <>Lista de cosas · {avance(lista).hechas} de {avance(lista).total}</> : <>Hacer lista de cosas por conseguir</>}
        </button>
      )}
      {!c.nuevo && (
        <div className="fila">
          <button className="boton crece" onClick={alHecho}>
            <Check size={16} /> {c.hecho ? 'Marcar pendiente' : c.tipo === 'pago' ? 'Ya lo pagué' : 'Ya está hecho'}
          </button>
          <button className="boton peligro" onClick={() => (c.serie_uuid ? setQuitando(true) : confirm('¿Quitar de la agenda?') && alQuitar(false))}>
            <Trash2 size={16} /> Quitar
          </button>
        </div>
      )}
      {quitando && (
        <div className="ag-quitar-serie">
          <p>Esto se repite. ¿Qué quito?</p>
          <div className="fila">
            <button className="boton peligro crece" onClick={() => alQuitar(false)}>Solo este</button>
            <button className="boton peligro crece" onClick={() => alQuitar(true)}>Este y los siguientes</button>
          </div>
        </div>
      )}
    </Hoja>
  )
}
