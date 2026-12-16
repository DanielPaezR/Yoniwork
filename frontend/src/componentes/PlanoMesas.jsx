// Plano del restaurante: cada mesa es un cuadro que se puede mover con el
// dedo para que quede como en el salón. Las posiciones van en % del plano,
// así se ve igual en cualquier pantalla.
import { useMemo, useRef, useState } from 'react'
import { Move, Check, X, LayoutGrid, List } from 'lucide-react'
import { pedir } from '../servicios/api'
import { totalDe } from '../servicios/caja'
import { pesosCorto } from '../utils/formato'

const TAMANOS = { chica: 14, normal: 18, grande: 24 }
const FORMAS = [['cuadrada', 'Cuadrada'], ['redonda', 'Redonda'], ['larga', 'Larga'], ['alta', 'Alta']]
// El plano es 3 de ancho por 4 de alto: un cuadrado mide en alto 3/4 de su ancho en %.
const ALTO_DE = 0.75

function medidas(forma, base) {
  return { ancho: base * (forma === 'larga' ? 1.8 : 1), alto: base * ALTO_DE * (forma === 'alta' ? 1.8 : 1) }
}
const baseDe = m => (m.forma === 'larga' ? m.ancho / 1.8 : m.ancho)
const tamanoDe = m => Object.entries(TAMANOS).reduce((a, [k, v]) => (Math.abs(v - baseDe(m)) < Math.abs(TAMANOS[a] - baseDe(m)) ? k : a), 'normal')

// Las mesas que nunca se han acomodado salen en cuadrícula.
function conPosicion(mesas) {
  let auto = 0
  return mesas.map(m => {
    if (m.pos_x != null && m.pos_y != null) {
      const f = m.forma || 'cuadrada'
      const d = medidas(f, TAMANOS.normal)
      return { ...m, forma: f, ancho: m.ancho || d.ancho, alto: m.alto || d.alto }
    }
    const i = auto++
    return { ...m, forma: 'cuadrada', pos_x: 5 + (i % 4) * 23.5, pos_y: 3 + Math.floor(i / 4) * 18, ...medidas('cuadrada', TAMANOS.normal) }
  })
}

const minutos = f => Math.max(0, Math.floor((Date.now() - new Date(f)) / 60000))

export default function PlanoMesas({ negocioId, mesas, cuentas, alTocar, alGuardar }) {
  const [vista, setVista] = useState(() => { try { return localStorage.getItem('caja_vista') || 'plano' } catch { return 'plano' } })
  const [zonaId, setZonaId] = useState(null)
  const [editando, setEditando] = useState(null) // copia de las mesas mientras se acomodan
  const [elegida, setElegida] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const plano = useRef(null)
  const arrastre = useRef(null)

  const zonas = useMemo(() => {
    if (!mesas) return []
    const z = mesas.zonas.map(z => ({ id: z.id, nombre: z.nombre, minimo: z.consumo_minimo, mesas: mesas.mesas.filter(m => m.zona_id === z.id) }))
    const otras = mesas.mesas.filter(m => !m.zona_id || !mesas.zonas.some(x => x.id === m.zona_id))
    if (otras.length) z.push({ id: 0, nombre: z.length ? 'Otras' : 'Salón', mesas: otras })
    return z.filter(g => g.mesas.length)
  }, [mesas])

  if (!mesas) return null
  if (!mesas.mesas.length) {
    return <p className="tenue">No hay mesas creadas. Yoni las agrega en Más → Menú y mesas. Mientras tanto usa “Venta en barra”.</p>
  }

  const zona = zonas.find(z => z.id === zonaId) || zonas[0]
  const lista = editando || conPosicion(zona.mesas)
  const cambiarVista = v => { setVista(v); try { localStorage.setItem('caja_vista', v) } catch {} }

  function infoMesa(m) {
    const c = cuentas.find(x => x.mesa_id === m.id)
    if (!c) return { c: null }
    const items = c.items.filter(i => i.menu_item_id)
    return {
      c,
      listo: items.some(i => i.estado === 'listo'),
      cocina: items.filter(i => i.estado === 'pendiente' && i.destino === 'cocina').reduce((a, i) => a + i.cantidad, 0),
      min: minutos(c.abierta_en),
    }
  }

  // ---- acomodar ----
  function empezar() {
    setEditando(conPosicion(zona.mesas)); setElegida(null)
    setTimeout(() => plano.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  function cancelar() { setEditando(null); setElegida(null) }
  const actualizar = (id, cambio) => setEditando(ms => ms.map(m => (m.id === id ? { ...m, ...cambio } : m)))

  function abajo(e, m) {
    if (!editando) return
    e.preventDefault()
    const r = plano.current.getBoundingClientRect()
    arrastre.current = { id: m.id, dx: (e.clientX - r.left) / r.width * 100 - m.pos_x, dy: (e.clientY - r.top) / r.height * 100 - m.pos_y }
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setElegida(m.id)
  }
  function mover(e) {
    const a = arrastre.current
    if (!a) return
    const r = plano.current.getBoundingClientRect()
    const m = editando.find(x => x.id === a.id)
    const x = Math.min(100 - m.ancho, Math.max(0, (e.clientX - r.left) / r.width * 100 - a.dx))
    const y = Math.min(100 - m.alto, Math.max(0, (e.clientY - r.top) / r.height * 100 - a.dy))
    actualizar(a.id, { pos_x: Math.round(x * 2) / 2, pos_y: Math.round(y * 2) / 2 })
  }
  const soltar = () => { arrastre.current = null }

  function forma(id, f) {
    const m = editando.find(x => x.id === id)
    const d = medidas(f, TAMANOS[tamanoDe(m)])
    actualizar(id, { forma: f, ...d, pos_x: Math.min(m.pos_x, 100 - d.ancho), pos_y: Math.min(m.pos_y, 100 - d.alto) })
  }
  function tamano(id, t) {
    const m = editando.find(x => x.id === id)
    const d = medidas(m.forma, TAMANOS[t])
    actualizar(id, { ...d, pos_x: Math.min(m.pos_x, 100 - d.ancho), pos_y: Math.min(m.pos_y, 100 - d.alto) })
  }

  async function guardar() {
    setGuardando(true)
    try {
      await pedir('POST', '/mesas/plano', {
        negocio_id: negocioId,
        mesas: editando.map(m => ({ id: m.id, pos_x: m.pos_x, pos_y: m.pos_y, ancho: m.ancho, alto: m.alto, forma: m.forma })),
      })
      setEditando(null)
      setElegida(null)
      alGuardar?.()
    } catch (e) {
      alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar el plano.' : e.message)
    }
    setGuardando(false)
  }

  const sel = editando?.find(m => m.id === elegida)

  return (
    <section className="tarjeta plano-tarjeta">
      <div className="fila-titulo">
        {zonas.length > 1 ? (
          <div className="chips desplazable sin-margen">
            {zonas.map(z => (
              <button key={z.id} className={`chip ${z.id === zona.id ? 'activo' : ''}`} disabled={!!editando}
                onClick={() => setZonaId(z.id)}>{z.nombre}</button>
            ))}
          </div>
        ) : <h3>{zona.nombre}</h3>}
        {!editando && (
          <div className="segmentos mini">
            <button className={`segmento ${vista === 'plano' ? 'activo' : ''}`} onClick={() => cambiarVista('plano')} aria-label="Ver plano"><LayoutGrid size={15} /></button>
            <button className={`segmento ${vista === 'lista' ? 'activo' : ''}`} onClick={() => cambiarVista('lista')} aria-label="Ver lista"><List size={15} /></button>
          </div>
        )}
      </div>
      {zona.minimo > 0 && <small className="tenue">Consumo mínimo {pesosCorto(zona.minimo)}</small>}

      {vista === 'lista' && !editando ? (
        <div className="mesas">
          {zona.mesas.map(m => {
            const i = infoMesa(m)
            return (
              <button key={m.id} className={`mesa ${i.c ? 'ocupada' : ''} ${i.listo ? 'listo' : ''} ${i.c?.pendiente ? 'pendiente-envio' : ''}`} onClick={() => alTocar(m)}>
                <strong>{m.nombre}</strong>
                {i.c ? <small>{pesosCorto(totalDe(i.c))}</small> : <small className="tenue">libre</small>}
                {i.c?.por_confirmar > 0 && <b className="insignia qr">QR</b>}
                {i.listo && <b className="insignia listo">🔔</b>}
              </button>
            )
          })}
        </div>
      ) : (
        <div ref={plano} className={`plano ${editando ? 'editando' : ''}`} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
          onClick={e => { if (editando && e.target === plano.current) setElegida(null) }}>
          {lista.map(m => {
            const i = editando ? { c: null } : infoMesa(m)
            const estilo = { left: `${m.pos_x}%`, top: `${m.pos_y}%`, width: `${m.ancho}%`, height: `${m.alto}%` }
            return (
              <button key={m.id} style={estilo}
                className={`mesa-plano ${m.forma} ${i.c ? 'ocupada' : ''} ${i.listo ? 'listo' : ''} ${i.c?.por_confirmar > 0 ? 'qr' : ''} ${elegida === m.id ? 'elegida' : ''}`}
                onPointerDown={e => abajo(e, m)}
                onClick={() => { if (!editando) alTocar(m) }}>
                <strong>{m.nombre}</strong>
                {!editando && (i.c
                  ? <small>{pesosCorto(totalDe(i.c))}<em>{i.min}′</em></small>
                  : <small className="tenue">libre</small>)}
                {i.listo && <b className="mp-marca listo">🔔</b>}
                {!i.listo && i.cocina > 0 && <b className="mp-marca cocina">🍳{i.cocina}</b>}
                {i.c?.por_confirmar > 0 && <b className="mp-marca qr">QR</b>}
              </button>
            )
          })}
          {editando && <span className="plano-pista">Arrastra cada mesa a su lugar</span>}
        </div>
      )}

      {editando ? (
        <>
          {sel ? (
            <div className="plano-herramientas">
              <strong>Mesa {sel.nombre}</strong>
              <div className="chips">
                {FORMAS.map(([k, t]) => <button key={k} className={`chip mini ${sel.forma === k ? 'activo' : ''}`} onClick={() => forma(sel.id, k)}>{t}</button>)}
              </div>
              <div className="chips">
                {Object.keys(TAMANOS).map(t => <button key={t} className={`chip mini ${tamanoDe(sel) === t ? 'activo' : ''}`} onClick={() => tamano(sel.id, t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
              </div>
            </div>
          ) : <p className="tenue pequeño">Toca una mesa para cambiarle la forma o el tamaño.</p>}
          <div className="fila">
            <button className="boton" onClick={cancelar}><X size={16} /> Cancelar</button>
            <button className="boton primario crece" disabled={guardando} onClick={guardar}><Check size={16} /> Guardar plano</button>
          </div>
        </>
      ) : vista === 'plano' && (
        <div className="plano-pie">
          <span className="leyenda"><i className="libre" /> Libre <i className="ocupada" /> Ocupada <i className="listo" /> Listo para llevar</span>
          <button className="boton chico" onClick={empezar}><Move size={14} /> Acomodar</button>
        </div>
      )}
    </section>
  )
}
