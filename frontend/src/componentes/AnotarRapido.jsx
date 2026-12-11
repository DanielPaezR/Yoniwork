// "Anotar rápido": un solo cuadro para escribir o dictar (con el micrófono del
// teclado) varias cosas de una. La app reconoce día, hora, plata y tipo, y lo
// muestra antes de guardar. Sirve sin señal y sin cuentas extra.
import { useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Hoja } from './InventarioHojas'
import { uuid } from '../servicios/api'
import { hoy } from '../utils/formato'
import { horaCorta } from '../servicios/personal'
import { TIPOS, ORDEN_TIPOS, diaBonito } from '../servicios/agenda'
import { refLista, avance, ordenarListas } from '../servicios/listas'
import { interpretar, separar, separarCosas } from '../servicios/anotar'
import { pesos } from '../utils/formato'

const BORRADOR = 'anotar_borrador'
const leerBorrador = () => { try { return localStorage.getItem(BORRADOR) || '' } catch { return '' } }
const guardarBorrador = t => { try { t ? localStorage.setItem(BORRADOR, t) : localStorage.removeItem(BORRADOR) } catch {} }

export default function AnotarRapido({ enviar, listas = [], destinoInicial, alCerrar, alGuardado }) {
  const h = hoy()
  const [texto, setTexto] = useState(leerBorrador)
  const [destino, setDestino] = useState(destinoInicial || 'agenda')
  // Lo que Yoni corrige a mano, por renglón (tipo, fecha, hora).
  const [ajustes, setAjustes] = useState({})
  const abiertas = useMemo(() => listas.filter(l => !l.archivada).sort(ordenarListas), [listas])
  const lista = destino !== 'agenda' && abiertas.find(l => refLista(l) === destino)
  const escribirTexto = t => { setTexto(t); guardarBorrador(t) }

  const notas = useMemo(() => {
    if (lista) return separarCosas(texto).map(t => ({ clave: t, titulo: t.slice(0, 200) }))
    return separar(texto).map(linea => {
      const n = { ...interpretar(linea, h), clave: linea }
      const a = ajustes[linea] || {}
      return { ...n, ...a, sinFecha: !(a.fecha || n.fecha), fecha: a.fecha || n.fecha || h }
    })
  }, [texto, lista, ajustes, h])

  const ajustar = (clave, cambio) => setAjustes(a => ({ ...a, [clave]: { ...a[clave], ...cambio } }))
  const siguienteTipo = t => ORDEN_TIPOS[(ORDEN_TIPOS.indexOf(t) + 1) % ORDEN_TIPOS.length]

  function nuevaLista() {
    const titulo = prompt('¿Para qué actividad es la lista?')?.trim()
    if (!titulo) return
    const id = uuid()
    enviar('/listas', { titulo: titulo.slice(0, 80), emoji: '📝', client_uuid: id }, 'POST', `Nueva lista: ${titulo}`)
    setDestino(id)
  }

  function guardar() {
    if (!notas.length) return
    if (lista) {
      for (const n of notas) enviar(`/listas/${refLista(lista)}/items`, { texto: n.titulo }, 'POST', `${lista.titulo}: ${n.titulo.slice(0, 40)}`)
    } else {
      for (const n of notas) {
        enviar('/agenda', {
          tipo: n.tipo, titulo: n.titulo, fecha: n.fecha,
          hora_inicio: n.hora || null, hora_fin: null, lugar: null, notas: null, negocio_id: null,
          monto: n.tipo === 'pago' && n.monto ? n.monto : null,
          recordar_min: n.hora ? 60 : n.tipo === 'pago' ? 1440 : null,
        }, 'POST', `Agenda: ${n.titulo}`)
      }
    }
    navigator.vibrate?.(20)
    escribirTexto('')
    setAjustes({})
    alGuardado?.(lista ? `${notas.length === 1 ? 'Quedó' : 'Quedaron'} en ${lista.titulo}` : `${notas.length === 1 ? 'Quedó' : 'Quedaron'} en la agenda`)
    alCerrar()
  }

  return (
    <Hoja titulo="✍️ Anotar rápido" alCerrar={alCerrar}>
      <div className="chips desplazable anotar-destinos">
        <button className={`chip ${!lista ? 'activo' : ''}`} onClick={() => setDestino('agenda')}>📅 Agenda</button>
        {abiertas.map(l => (
          <button key={refLista(l)} className={`chip ${lista === l ? 'activo' : ''}`} onClick={() => setDestino(refLista(l))}>
            {l.emoji || '📝'} {l.titulo}{avance(l).faltan > 0 && <small> · {avance(l).faltan}</small>}
          </button>
        ))}
        <button className="chip" onClick={nuevaLista}><Plus size={14} /> Lista nueva</button>
      </div>

      <textarea className="campo anotar-texto" rows={4} autoFocus value={texto} onChange={e => escribirTexto(e.target.value)}
        placeholder={lista
          ? 'Ej: globos, 20 sillas, hielo, mantel blanco'
          : 'Ej: Mañana a las 3 reunión con el del sonido. El viernes pagar arriendo 2 millones. Llamar a Laura'} />
      <small className="tenue">
        🎤 Para dictar, toca el micrófono del teclado. {lista ? 'Separa con comas o renglones.' : 'Una cosa por renglón o separadas por punto.'}
      </small>

      {notas.length > 0 && (
        <div className="anotar-vista">
          {notas.map(n => lista ? (
            <div key={n.clave} className="anotar-nota cosa">☐ <span className="crece">{n.titulo}</span></div>
          ) : (
            <div key={n.clave} className="anotar-nota" style={{ '--color': TIPOS[n.tipo].color }}>
              <button className="anotar-tipo" onClick={() => ajustar(n.clave, { tipo: siguienteTipo(n.tipo) })} aria-label={`Tipo: ${TIPOS[n.tipo].nombre}. Toca para cambiar`}>
                {TIPOS[n.tipo].emoji}<small>{TIPOS[n.tipo].nombre}</small>
              </button>
              <div className="crece">
                <strong>{n.titulo}</strong>
                <div className="anotar-cuando">
                  <label className={n.sinFecha ? 'tenue' : ''}>
                    {n.sinFecha ? 'Hoy (sin día)' : diaBonito(n.fecha)}
                    <input type="date" value={n.fecha} onChange={e => e.target.value && ajustar(n.clave, { fecha: e.target.value })} />
                  </label>
                  <label className={n.hora ? '' : 'tenue'}>
                    {n.hora ? horaCorta(n.hora) : 'Sin hora'}
                    <input type="time" value={n.hora || ''} onChange={e => ajustar(n.clave, { hora: e.target.value || null })} />
                  </label>
                  {n.tipo === 'pago' && n.monto > 0 && <b>{pesos(n.monto)}</b>}
                </div>
              </div>
            </div>
          ))}
          {!lista && <small className="tenue">Toca el ícono para cambiar el tipo, o el día y la hora para corregirlos.</small>}
        </div>
      )}

      <div className="fila-botones">
        {texto && <button className="boton" onClick={() => { escribirTexto(''); setAjustes({}) }}><X size={16} /> Borrar</button>}
        <button className="boton primario grande" disabled={!notas.length} onClick={guardar}>
          {notas.length === 0 ? 'Guardar' : notas.length === 1 ? 'Guardar' : `Guardar las ${notas.length}`}
          {lista ? ` en ${lista.titulo}` : ''}
        </button>
      </div>
    </Hoja>
  )
}
