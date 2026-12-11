// Listas de Yoni: una por actividad ("Quince de Valentina", "Matrimonio de
// los Gómez"), con las cosas por conseguir o por hacer. Se agregan rápido
// (Enter y sigue escribiendo; pegar varias líneas agrega varias) y se marcan
// con un toque. Pueden ir enlazadas a un evento de la agenda.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Trash2, Check, RotateCcw, Copy, Archive, ArchiveRestore, Pencil, CalendarDays, ListChecks, ChevronDown, Share2, Link2, Users, RefreshCw, Hand } from 'lucide-react'
import { Hoja, Campo } from './InventarioHojas'
import { uuid } from '../servicios/api'
import { hoy, sumarDias } from '../utils/formato'
import { horaCorta } from '../servicios/personal'
import { tipoDe, diaBonito } from '../servicios/agenda'
import { EMOJIS, refLista, refCosa, avance, cuandoEs, ordenarListas, tokenNuevo, enlaceDe, sinVer } from '../servicios/listas'

// ---------- todas las listas ----------
export function VistaListas({ listas, alAbrir, alNueva }) {
  const [verArchivadas, setVerArchivadas] = useState(false)
  const activas = useMemo(() => listas.filter(l => !l.archivada).sort(ordenarListas), [listas])
  const archivadas = listas.filter(l => l.archivada)

  return (
    <div className="listas">
      {activas.map(l => <TarjetaLista key={refLista(l)} l={l} alAbrir={() => alAbrir(refLista(l))} />)}
      {activas.length === 0 && (
        <div className="vacio ag-vacio">
          <ListChecks size={34} />
          <p><b>Sin listas todavía</b><br />Haz una por actividad: el quince de mañana, el matrimonio del sábado, el mercado del bar… y ve marcando lo que ya está.</p>
          <button className="boton primario" onClick={alNueva}><Plus size={18} /> Nueva lista</button>
        </div>
      )}
      {archivadas.length > 0 && (
        <>
          <button className="lista-archivadas" onClick={() => setVerArchivadas(v => !v)}>
            <Archive size={15} /> Archivadas ({archivadas.length}) <ChevronDown size={15} className={verArchivadas ? 'girado' : ''} />
          </button>
          {verArchivadas && archivadas.map(l => <TarjetaLista key={refLista(l)} l={l} alAbrir={() => alAbrir(refLista(l))} />)}
        </>
      )}
    </div>
  )
}

function TarjetaLista({ l, alAbrir }) {
  const a = avance(l)
  const cuando = cuandoEs(l)
  const faltan = l.items.filter(i => !i.hecho)
  return (
    <button className={`lista-tarjeta ${a.completa ? 'completa' : ''} ${l.archivada ? 'archivada' : ''} ${l.pendiente ? 'por-enviar' : ''}`} onClick={alAbrir}>
      <span className="lista-emoji">{l.emoji || '📝'}</span>
      <div className="crece">
        <div className="lista-cab">
          <strong>{l.titulo}</strong>
          {sinVer(l) > 0 && <small className="lista-nuevos">🙋 {sinVer(l)} nuevo{sinVer(l) === 1 ? '' : 's'}</small>}
          {cuando && <small className={`lista-cuando ${cuando.pronto ? 'pronto' : ''} ${cuando.pasado ? 'pasado' : ''}`}>{cuando.texto}</small>}
        </div>
        {a.total > 0 && (
          <div className="lista-avance">
            <div className="barra-avance"><span style={{ width: `${(100 * a.hechas) / a.total}%` }} /></div>
            <small>{a.completa ? '¡Todo listo! 🎉' : `${a.hechas} de ${a.total}`}</small>
          </div>
        )}
        {a.total === 0 && <small className="tenue">Vacía: toca para agregar cosas</small>}
        {l.token && <small className="lista-compartida"><Users size={12} /> Compartida{l.permiso === 'marcar' ? ' · el encargado marca' : ''}</small>}
        {faltan.length > 0 && <small className="lista-faltan">Falta: {faltan.slice(0, 3).map(i => i.texto).join(' · ')}{faltan.length > 3 ? ` y ${faltan.length - 3} más` : ''}</small>}
      </div>
    </button>
  )
}

// ---------- una lista abierta ----------
export function ListaAbierta({ l, enviar, alCerrar, alEditar, alCopiar, alQuitar }) {
  const [texto, setTexto] = useState('')
  const [verHechas, setVerHechas] = useState(true)
  const [compartir, setCompartir] = useState(false)
  const entrada = useRef(null)
  // Lo que pidieron por el enlace se resalta mientras la lista esté abierta;
  // al abrirla queda como visto (ya no sale en Avisos).
  const [nuevos] = useState(() => new Set(l.items.filter(i => i.visto === false).map(refCosa)))
  useEffect(() => { if (nuevos.size) enviar(`/listas/${refLista(l)}/visto`, {}, 'POST', `${l.titulo}: visto`) }, [])
  const ref = refLista(l)
  const a = avance(l)
  const cuando = cuandoEs(l)
  const pendientes = l.items.filter(i => !i.hecho)
  const hechas = l.items.filter(i => i.hecho)

  function agregar(lineas) {
    const textos = lineas.map(t => t.trim()).filter(Boolean)
    for (const t of textos) enviar(`/listas/${ref}/items`, { texto: t.slice(0, 200) }, 'POST', `${l.titulo}: ${t.slice(0, 40)}`)
    setTexto('')
    entrada.current?.focus()
  }
  const marcar = i => {
    const hecho = !i.hecho
    if (hecho) navigator.vibrate?.(a.faltan === 1 ? [20, 60, 20] : 10)
    enviar(`/listas/items/${refCosa(i)}`, { hecho }, 'PATCH', `${l.titulo}: ${i.texto.slice(0, 40)} ${hecho ? '✓' : ''}`)
  }
  const quitarCosa = i => enviar(`/listas/items/${refCosa(i)}/quitar`, {}, 'POST', `${l.titulo}: quitar ${i.texto.slice(0, 40)}`)

  const fila = i => (
    <div key={refCosa(i)} className={`lista-cosa ${i.hecho ? 'hecho' : ''} ${i.pendiente ? 'por-enviar' : ''} ${nuevos.has(refCosa(i)) ? 'nueva' : ''}`}>
      <button className="lista-marca" onClick={() => marcar(i)} aria-label={i.hecho ? 'Desmarcar' : 'Marcar como listo'}>
        <span className="ag-check">{i.hecho && <Check size={15} strokeWidth={3} />}</span>
        <span className="crece">
          <span>{i.texto}</span>
          {(i.pedido_por || i.hecho_por) && (
            <small className="lista-quien">
              {i.pedido_por && <>🙋 Lo pidió {i.pedido_por}</>}{i.pedido_por && i.hecho && i.hecho_por && ' · '}{i.hecho && i.hecho_por && <>✓ {i.hecho_por}</>}
            </small>
          )}
        </span>
      </button>
      <button className="icono tenue" onClick={() => quitarCosa(i)} aria-label={`Quitar ${i.texto}`}><Trash2 size={16} /></button>
    </div>
  )

  return (
    <Hoja titulo={`${l.emoji || '📝'} ${l.titulo}`} alCerrar={alCerrar}>
      <div className="lista-info">
        {cuando && <span><CalendarDays size={14} /> {cuando.texto}{l.compromiso_titulo && l.compromiso_titulo !== l.titulo ? ` · ${l.compromiso_titulo}` : ''}{l.compromiso_hora ? ` · ${horaCorta(l.compromiso_hora)}` : ''}</span>}
        {a.total > 0 && <span className="crece lista-avance"><span className="barra-avance"><span style={{ width: `${(100 * a.hechas) / a.total}%` }} /></span><small>{a.hechas}/{a.total}</small></span>}
      </div>
      <button className={`lista-compartir ${l.token ? 'activa' : ''}`} onClick={() => setCompartir(true)}>
        {l.token
          ? <><Users size={18} /><span className="crece">Compartida{l.permiso === 'marcar' ? ' · el encargado puede marcar' : ' · pueden pedirte cosas'}</span><Share2 size={17} /></>
          : <><Share2 size={18} /><span className="crece">Compartir con los del evento</span><small>Te piden cosas sin llamarte</small></>}
      </button>
      {a.completa && <p className="lista-celebra">🎉 ¡Todo listo para {l.titulo}!</p>}

      <form className="lista-agregar" onSubmit={e => { e.preventDefault(); agregar([texto]) }}>
        <input ref={entrada} className="campo" value={texto} onChange={e => setTexto(e.target.value)} enterKeyHint="done"
          placeholder="Agregar: ej. comprar velas, confirmar el DJ…" maxLength={500}
          onPaste={e => {
            const t = e.clipboardData.getData('text')
            if (t.includes('\n')) { e.preventDefault(); agregar(t.split(/\r?\n/).map(x => x.replace(/^\s*([-*•]|\d+[.)])\s*/, ''))) }
          }} />
        <button className="boton primario" disabled={!texto.trim()} aria-label="Agregar"><Plus size={20} /></button>
      </form>

      <div className="lista-cosas">
        {pendientes.map(fila)}
        {pendientes.length === 0 && a.total === 0 && <p className="tenue">Escribe arriba lo que hay que conseguir o hacer. Enter y sigues con la siguiente.</p>}
      </div>
      {hechas.length > 0 && (
        <>
          <button className="lista-archivadas" onClick={() => setVerHechas(v => !v)}>
            <Check size={15} /> Listo ({hechas.length}) <ChevronDown size={15} className={verHechas ? 'girado' : ''} />
          </button>
          {verHechas && <div className="lista-cosas">{hechas.map(fila)}</div>}
        </>
      )}

      <div className="lista-acciones">
        <button className="boton chico" onClick={alEditar}><Pencil size={15} /> Editar</button>
        <button className="boton chico" onClick={alCopiar}><Copy size={15} /> Copiar</button>
        {hechas.length > 0 && (
          <button className="boton chico" onClick={() => confirm('¿Desmarcar todo para volver a usar la lista?') && enviar(`/listas/${ref}/reiniciar`, {}, 'POST', `${l.titulo}: desmarcar todo`)}>
            <RotateCcw size={15} /> Desmarcar todo
          </button>
        )}
        <button className="boton chico" onClick={() => { enviar(`/listas/${ref}`, { archivada: !l.archivada }, 'PATCH', `${l.titulo}: ${l.archivada ? 'sacar de archivadas' : 'archivar'}`); alCerrar() }}>
          {l.archivada ? <><ArchiveRestore size={15} /> Sacar de archivadas</> : <><Archive size={15} /> Archivar</>}
        </button>
        <button className="boton chico peligro" onClick={() => confirm(`¿Borrar la lista "${l.titulo}" con todo lo que tiene?`) && alQuitar()}>
          <Trash2 size={15} /> Borrar
        </button>
      </div>
      {compartir && createPortal(<CompartirLista l={l} enviar={enviar} alCerrar={() => setCompartir(false)} />, document.body)}
    </Hoja>
  )
}

// ---------- compartir por enlace ----------
// Quien abre el enlace no necesita usuario: ve lo que falta y pide cosas (a
// Yoni le llega notificación). Con "marcar", el encargado de la actividad
// también marca lo que va consiguiendo.
function CompartirLista({ l, enviar, alCerrar }) {
  const [copiado, setCopiado] = useState(false)
  const ref = refLista(l)
  // Al abrir por primera vez ya queda el enlace listo (sirve aunque no haya señal).
  useEffect(() => { if (!l.token) enviar(`/listas/${ref}/compartir`, { token: tokenNuevo(), permiso: 'pedir' }, 'POST', `${l.titulo}: compartir`) }, [])
  if (!l.token) return null
  const url = enlaceDe(l)
  const mensaje = `${l.emoji || '📝'} *${l.titulo}*\nAquí ves lo que falta y me puedes pedir algo más${l.permiso === 'marcar' ? ' (y marcar lo que ya conseguiste)' : ''}:\n${url}`

  async function enviarEnlace() {
    try {
      if (navigator.share) { await navigator.share({ title: l.titulo, text: mensaje.replace(url, '').trim(), url }); return }
    } catch (e) { if (e.name === 'AbortError') return }
    window.open(`https://wa.me/?text=${encodeURIComponent(mensaje)}`, '_blank')
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(url); setCopiado(true); setTimeout(() => setCopiado(false), 2000) } catch { prompt('Copia el enlace:', url) }
  }
  const permiso = p => enviar(`/listas/${ref}/compartir`, { permiso: p }, 'POST', `${l.titulo}: ${p === 'marcar' ? 'el encargado puede marcar' : 'solo pedir'}`)

  return (
    <Hoja titulo="Compartir lista" alCerrar={alCerrar}>
      <p className="tenue lista-explica">Mándale el enlace a los que están contigo en <b>{l.titulo}</b>. Lo abren sin usuario ni clave, ven lo que falta y, si necesitan algo más, te lo piden ahí: te llega una notificación y queda en la lista.</p>
      <button className="boton primario grande" onClick={enviarEnlace}><Share2 size={18} /> Enviar enlace (WhatsApp…)</button>
      <button className="boton grande lista-enlace" onClick={copiar}>
        <Link2 size={17} /> <span className="crece">{copiado ? '¡Copiado!' : url.replace(/^https?:\/\//, '')}</span>
      </button>

      <h3 className="lista-sub">¿Qué pueden hacer?</h3>
      <div className="lista-permisos">
        <button className={`lista-permiso ${l.permiso !== 'marcar' ? 'activo' : ''}`} onClick={() => permiso('pedir')}>
          <span>🙋</span><div><strong>Ver y pedir</strong><small>Para todos los del evento</small></div>
        </button>
        <button className={`lista-permiso ${l.permiso === 'marcar' ? 'activo' : ''}`} onClick={() => permiso('marcar')}>
          <span><Hand size={20} /></span><div><strong>También marcar lo que consiguen</strong><small>Para el encargado de la actividad</small></div>
        </button>
      </div>

      <div className="lista-acciones">
        <button className="boton chico" onClick={() => confirm('El enlace de ahora deja de servir y se crea uno nuevo. ¿Sigo?') && enviar(`/listas/${ref}/compartir`, { nuevo: true, token: tokenNuevo() }, 'POST', `${l.titulo}: enlace nuevo`)}>
          <RefreshCw size={15} /> Cambiar enlace
        </button>
        <button className="boton chico peligro" onClick={() => { if (confirm('¿Dejar de compartir? El enlace deja de servir.')) { enviar(`/listas/${ref}/dejar-de-compartir`, {}, 'POST', `${l.titulo}: dejar de compartir`); alCerrar() } }}>
          Dejar de compartir
        </button>
      </div>
    </Hoja>
  )
}

// ---------- crear, editar o copiar una lista ----------
// proximos: compromisos de la agenda a los que se puede enlazar.
export function EditarLista({ l, copiaDe, listas, proximos, alCerrar, alGuardar }) {
  const base = l || copiaDe
  const h = hoy()
  const [f, setF] = useState(() => ({
    titulo: l ? l.titulo : copiaDe ? `${copiaDe.titulo} (copia)` : '',
    emoji: base?.emoji || '🎉',
    fecha: l?.fecha || '',
    compromiso: l ? (l.compromiso_ref || l.compromiso_uuid || (l.compromiso_id ? String(l.compromiso_id) : null)) : null,
    desde: copiaDe ? refLista(copiaDe) : null,
  }))
  const [error, setError] = useState('')
  const plantilla = listas.find(x => refLista(x) === f.desde)
  const elegido = proximos.find(c => refDe(c) === f.compromiso)

  function guardar() {
    if (!f.titulo.trim()) return setError('Escribe el nombre de la lista')
    const cuerpo = { titulo: f.titulo.trim(), emoji: f.emoji, fecha: f.compromiso ? null : (f.fecha || null), compromiso_ref: f.compromiso || null }
    if (!l && plantilla) cuerpo.items = plantilla.items.map(i => ({ texto: i.texto, client_uuid: uuid() }))
    alGuardar(cuerpo)
  }

  return (
    <Hoja titulo={l ? 'Editar lista' : copiaDe ? 'Copiar lista' : 'Nueva lista'} alCerrar={alCerrar}>
      <Campo etiqueta="Para qué es">
        <input className="campo" value={f.titulo} onChange={e => setF(x => ({ ...x, titulo: e.target.value }))} maxLength={120}
          placeholder="Ej: Quince de Valentina" />
      </Campo>
      <div className="lista-emojis">
        {EMOJIS.map(e => (
          <button key={e} className={`lista-emoji-op ${f.emoji === e ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, emoji: e }))}>{e}</button>
        ))}
      </div>

      {proximos.length > 0 && (
        <Campo etiqueta="¿Es de algo de tu agenda?">
          <div className="chips lista-enlaces">
            <button className={`chip ${!f.compromiso ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, compromiso: null }))}>No</button>
            {proximos.map(c => (
              <button key={refDe(c)} className={`chip ${f.compromiso === refDe(c) ? 'activo' : ''}`}
                onClick={() => setF(x => ({ ...x, compromiso: refDe(c), titulo: x.titulo || c.titulo }))}>
                {tipoDe(c.tipo).emoji} {c.titulo} · {diaBonito(c.fecha)}
              </button>
            ))}
          </div>
        </Campo>
      )}
      {f.compromiso
        ? <small className="tenue">La lista queda con la fecha de {elegido ? `"${elegido.titulo}"` : 'ese compromiso'} y sale en su tarjeta de la agenda.</small>
        : (
          <Campo etiqueta="Para cuándo (opcional)">
            <div className="ag-fechas">
              <button className={`chip ${f.fecha === h ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, fecha: h }))}>Hoy</button>
              <button className={`chip ${f.fecha === sumarDias(h, 1) ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, fecha: sumarDias(h, 1) }))}>Mañana</button>
              <input className="campo" type="date" value={f.fecha} onChange={e => setF(x => ({ ...x, fecha: e.target.value }))} />
            </div>
            {f.fecha && <small className="tenue">{diaBonito(f.fecha)} · <button className="enlace" onClick={() => setF(x => ({ ...x, fecha: '' }))}>sin fecha</button></small>}
          </Campo>
        )}

      {!l && listas.some(x => x.items.length) && (
        <Campo etiqueta="Empezar con las cosas de otra lista">
          <div className="chips">
            <button className={`chip ${!f.desde ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, desde: null }))}>Vacía</button>
            {listas.filter(x => x.items.length).map(x => (
              <button key={refLista(x)} className={`chip ${f.desde === refLista(x) ? 'activo' : ''}`} onClick={() => setF(y => ({ ...y, desde: refLista(x) }))}>
                {x.emoji || '📝'} {x.titulo} ({x.items.length})
              </button>
            ))}
          </div>
          {plantilla && <small className="tenue">Se copian sus {plantilla.items.length} cosas, todas sin marcar.</small>}
        </Campo>
      )}

      {error && <p className="error">{error}</p>}
      <button className="boton primario grande" onClick={guardar}>{l ? 'Guardar cambios' : <><ListChecks size={18} /> Crear lista</>}</button>
    </Hoja>
  )
}

const refDe = c => c.client_uuid || String(c.id)
