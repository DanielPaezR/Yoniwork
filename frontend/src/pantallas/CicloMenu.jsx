// Ciclo del menú del día: los encargados (o Yoni) arman los días del ciclo
// con lo que trae cada plato. Cada día que abren avanza un día; aquí se ve
// qué toca hoy y hasta cuándo alcanza el ciclo.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2, Repeat, Copy, ChevronDown, ChevronUp } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import PlatosDeHoy from '../componentes/PlatosDeHoy'
import { useDatos, pedir, sesion } from '../servicios/api'
import { negocioCaja } from '../servicios/caja'
import { fechaLarga, hoy } from '../utils/formato'

const platoVacio = tipo => ({ nombre: '', incluye: '', tipo })
const diaVacio = () => ({ platos: [platoVacio('sopa'), platoVacio('seco')] })
const GRUPOS = [
  { tipo: 'menu', titulo: '🍱 Menú completo', uno: 'Menú completo' },
  { tipo: 'sopa', titulo: '🍲 Sopas', ejemplo: 'Sopa (ej. Sopa de guineo)', uno: 'Sopa' },
  { tipo: 'seco', titulo: '🍽️ Secos', ejemplo: 'Seco (ej. Carne molida)', uno: 'Seco' },
]
const esDomingo = f => new Date(f + 'T12:00:00Z').getUTCDay() === 0
const igual = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

// Un día guardado antes de separar sopas y secos: cada plato toma su tipo de
// la lista, y los secos que traía la sopa pasan a verse en el día.
function separar(platos, lista) {
  const de = n => lista.find(x => igual(x.nombre, n))
  const l = platos.map(p => ({ ...p, tipo: p.tipo || de(p.nombre)?.tipo || 'seco' }))
  if (platos.some(p => !p.tipo)) for (const p of [...l]) if (p.tipo === 'sopa') ponerSecos(l, de(p.nombre))
  for (const g of GRUPOS) if (g.tipo !== 'menu' && !l.some(p => p.tipo === g.tipo)) l.push(platoVacio(g.tipo))
  return l
}
// Agrega (en la misma lista) los secos que trae esa sopa y que aún no están.
function ponerSecos(l, sopa) {
  if (sopa?.tipo !== 'sopa') return
  for (const s of sopa.secos) if (!l.some(x => igual(x.nombre, s))) l.push({ nombre: s, incluye: '', tipo: 'seco' })
}

export default function CicloMenu() {
  const navegar = useNavigate()
  const usuario = sesion.usuario()
  const { datos: negocios } = useDatos('/negocios')
  const restaurantes = (negocios || []).filter(n => n.tipo !== 'discoteca')
  const [elegido, setElegido] = useState(null)
  const negocioId = usuario?.negocio_id || elegido || Number(negocioCaja()) || restaurantes[0]?.id || null
  const { datos, recargar } = useDatos(negocioId ? `/menu-ciclo?negocio_id=${negocioId}` : null)
  const [form, setForm] = useState(null) // { inicio, salta_domingo, dias: [{ platos }] }
  const [abierto, setAbierto] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [cambiado, setCambiado] = useState(false)
  const [verPasados, setVerPasados] = useState(false)

  // Cuando llegan los datos se arma el formulario (o uno nuevo con 1 día).
  useEffect(() => {
    if (!datos || cambiado) return
    const c = datos.ciclo
    setForm(c
      ? { inicio: c.inicio, salta_domingo: c.salta_domingo, dias: c.dias.map(d => ({ platos: separar(d.platos, datos.lista || []) })) }
      : { inicio: datos.hoy || hoy(), salta_domingo: false, dias: [diaVacio()] })
    // Con días guardados entra con todos cerrados, para verlos de una.
    if (!c && abierto === null) setAbierto(0)
  }, [datos])

  const cambiar = f => { setCambiado(true); setForm(x => f(x)) }
  const lista = datos?.lista || []
  const cambiarDia = (d, f) => cambiar(x => ({ ...x, dias: x.dias.map((dia, i) => (i !== d ? dia : { platos: f(dia.platos) })) }))
  const ponerPlato = (d, p, cambio) => cambiarDia(d, l => l.map((pl, j) => (j === p ? { ...pl, ...cambio } : pl)))
  // Menú completo: una sopa con su seco; se llama "Sopa + Seco".
  const ponerMenu = (d, p, cambio) => cambiarDia(d, l => l.map((pl, j) => {
    if (j !== p) return pl
    const n = { ...pl, ...cambio }
    return { ...n, nombre: [n.sopa, n.seco].map(x => (x || '').trim()).filter(Boolean).join(' + ') }
  }))
  // Uno guardado en la lista entra de un toque; la sopa trae sus secos.
  const ponerGuardado = (d, g) => cambiarDia(d, l => {
    const n = [...l], vacio = n.findIndex(p => p.tipo === g.tipo && !p.nombre.trim()), nuevo = { nombre: g.nombre, incluye: g.incluye, tipo: g.tipo, ...(g.tipo === 'menu' ? { sopa: g.sopa, seco: g.secos[0] } : {}) }
    if (vacio >= 0) n[vacio] = nuevo
    else n.push(nuevo)
    if (g.tipo === 'sopa' && g.secos.length) { const sinVacios = n.filter(p => p.tipo !== 'seco' || p.nombre.trim()); ponerSecos(sinVacios, g); return sinVacios }
    return n
  })
  // Si escriben a mano una sopa que ya está en la lista, también trae sus secos.
  const alEscribir = (d, p) => {
    const g = p.tipo === 'sopa' && p.nombre.trim() && lista.find(x => igual(x.nombre, p.nombre))
    if (g && g.secos.length && !form.dias[d].platos.some(x => x.tipo === 'seco' && x.nombre.trim())) cambiarDia(d, l => { const n = l.filter(x => x.tipo !== 'seco' || x.nombre.trim()); ponerSecos(n, g); return n })
  }

  // Fechas que cubre lo que está en pantalla (igual que el servidor).
  const fechas = []
  if (form) {
    for (let f = form.inicio; fechas.length < form.dias.length;) {
      const dom = new Date(f + 'T12:00:00Z').getUTCDay() === 0
      if (!(form.salta_domingo && dom)) fechas.push(f)
      f = new Date(new Date(f + 'T12:00:00Z').getTime() + 86400000).toISOString().slice(0, 10)
    }
  }
  const hoyIso = datos?.hoy || hoy()
  let siguiente = fechas.at(-1) && new Date(new Date(fechas.at(-1) + 'T12:00:00Z').getTime() + 86400000).toISOString().slice(0, 10)
  if (siguiente && form.salta_domingo && esDomingo(siguiente)) siguiente = new Date(new Date(siguiente + 'T12:00:00Z').getTime() + 86400000).toISOString().slice(0, 10)
  const fin = fechas[fechas.length - 1]
  const faltan = fechas.filter(f => f > hoyIso).length

  // El ciclo ya terminó: sus días se corren para que hoy sea el que sigue.
  function agregarHoy() {
    let inicio = hoyIso
    for (let n = form.dias.length; n > 0;) {
      inicio = new Date(new Date(inicio + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10)
      if (!(form.salta_domingo && esDomingo(inicio))) n--
    }
    setAbierto(form.dias.length)
    cambiar(x => ({ ...x, inicio, dias: [...x.dias, diaVacio()] }))
  }
  async function guardar() {
    const cojo = form.dias.findIndex(d => d.platos.some(p => p.tipo === 'menu' && !p.sopa?.trim() !== !p.seco?.trim()))
    if (cojo >= 0) {
      setAbierto(cojo)
      const m = form.dias[cojo].platos.find(p => p.tipo === 'menu' && !p.sopa?.trim() !== !p.seco?.trim())
      return alert(`Al menú completo de «${m.nombre}» le falta ${m.sopa?.trim() ? 'el seco' : 'la sopa'}.`)
    }
    setGuardando(true)
    try {
      await pedir('PUT', '/menu-ciclo', { negocio_id: negocioId, ...form })
      setCambiado(false); recargar()
    } catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar el ciclo.' : e.message) }
    setGuardando(false)
  }
  async function repetir() {
    if (!confirm('El mismo ciclo vuelve a empezar después del último día. ¿Repetirlo?')) return
    try { await pedir('POST', '/menu-ciclo/repetir', { negocio_id: negocioId }); setCambiado(false); recargar() } catch (e) { alert(e.message) }
  }

  return (
    <>
      <Cabecera titulo="Menú del día" ayuda="ciclo" alVolver={() => { if (!cambiado || confirm('Tienes cambios sin guardar en el menú. ¿Salir sin guardarlos?')) navegar(-1) }} />
      {!usuario?.negocio_id && restaurantes.length > 1 && (
        <div className="chips">
          {restaurantes.map(n => (
            <button key={n.id} className={`chip cuenta ${n.id === negocioId ? 'activo' : ''}`} style={{ '--color': n.color }}
              onClick={() => { setElegido(n.id); setCambiado(false); setForm(null); setAbierto(null) }}>{n.nombre}</button>
          ))}
        </div>
      )}
      {!form && <p className="tenue">Cargando…</p>}
      {form && (
        <>
          <p className="tenue pequeño">Abre un día y pon menús completos, o las sopas y los secos por separado. Lo que escribas nuevo queda guardado como botón para los demás días.</p>
          <section className={`tarjeta ciclo-estado ${fin && fin < hoyIso ? 'vencido' : faltan <= 2 ? 'por-acabar' : ''}`}>
            {fin && fin >= hoyIso ? (
              <>
                <strong>Cubre hasta el {fechaLarga(fin)}</strong>
                <span>{faltan === 0 ? 'Hoy es el último día del ciclo' : faltan === 1 ? 'Falta 1 día después de hoy' : `Faltan ${faltan} días después de hoy`}</span>
              </>
            ) : fin ? (
              <><strong>El ciclo terminó el {fechaLarga(fin)}</strong><span>Repítelo, o agrega el día de hoy.</span></>
            ) : <strong>Arma los días del ciclo</strong>}
            {fin && fin < hoyIso && !(form.salta_domingo && esDomingo(hoyIso)) && <button className="boton chico primario" onClick={agregarHoy}><Plus size={14} /> Agregar hoy</button>}
            {datos?.ciclo && fin && <button className="boton chico" onClick={repetir}><Repeat size={14} /> Repetir el ciclo</button>}
          </section>


          <datalist id="sopas-guardadas">{lista.filter(x => x.tipo === 'sopa').map(x => <option key={x.id} value={x.nombre} />)}</datalist>
          <datalist id="secos-guardados">{lista.filter(x => x.tipo === 'seco').map(x => <option key={x.id} value={x.nombre} />)}</datalist>
          {fechas.some(f => f < hoyIso) && fin >= hoyIso && (
            <button className="boton chico" aria-expanded={verPasados} onClick={() => setVerPasados(v => !v)}>
              {verPasados ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Días que ya pasaron ({fechas.filter(f => f < hoyIso).length})
            </button>
          )}
          {form.dias.map((d, i) => {
            if (fechas[i] < hoyIso && fin >= hoyIso && !verPasados) return null
            const esHoy = fechas[i] === hoyIso
            const abiertoAqui = abierto === i
            const resumen = GRUPOS.map(g => [g, d.platos.filter(p => p.tipo === g.tipo && p.nombre.trim()).map(p => p.nombre)]).filter(([, l]) => l.length)
            return (
              <section key={i} className={`tarjeta ciclo-dia ${esHoy ? 'hoy' : ''} ${fechas[i] < hoyIso ? 'pasado' : ''}`}>
                <button className="ciclo-dia-cabeza" onClick={() => setAbierto(abiertoAqui ? -1 : i)}>
                  <b className="ciclo-num">{i + 1}</b>
                  <span className="crece">
                    <strong>{esHoy ? 'Hoy · ' : ''}{fechaLarga(fechas[i])}</strong>
                    {!abiertoAqui && (resumen.length ? resumen.map(([g, l]) => <small key={g.tipo}>{g.titulo.split(' ')[0]} {l.join(' · ')}</small>) : <small>Sin platos todavía</small>)}
                  </span>
                  {abiertoAqui ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </button>
                {abiertoAqui && (
                  <div className="ciclo-platos">
                    {GRUPOS.map(g => {
                      const guardados = lista.filter(x => x.tipo === g.tipo && !x.fijo && !d.platos.some(p => igual(p.nombre, x.nombre)))
                      return (
                        <div key={g.tipo} className="ciclo-grupo">
                          <h3>{g.titulo}</h3>
                          {(datos?.fijos || []).some(f => f.tipo === g.tipo) && <p className="tenue pequeño ciclo-fijos">📌 Todos los días: <b>{datos.fijos.filter(f => f.tipo === g.tipo).map(f => f.nombre).join(' · ')}</b></p>}
                          {d.platos.map((p, j) => p.tipo === g.tipo && (
                            <div key={j} className="ciclo-plato">
                              <div className="fila">
                                {g.tipo === 'menu' ? (
                                  <div className="crece ciclo-menu">
                                    <input className="campo" list="sopas-guardadas" placeholder="🍲 Sopa (ej. Sopa de guineo)" aria-label="Sopa del menú" value={p.sopa || ''} maxLength={80} onChange={e => ponerMenu(i, j, { sopa: e.target.value })} />
                                    <input className="campo" list="secos-guardados" placeholder="🍽️ Seco (ej. Carne molida)" aria-label="Seco del menú" value={p.seco || ''} maxLength={50} onChange={e => ponerMenu(i, j, { seco: e.target.value })} />
                                  </div>
                                ) : <input className="campo crece" placeholder={g.ejemplo} aria-label={g.uno} value={p.nombre} maxLength={80}
                                  onChange={e => ponerPlato(i, j, { nombre: e.target.value })} onBlur={() => alEscribir(i, p)} />}
                                <button className="icono" aria-label={`Quitar ${p.nombre || g.uno.toLowerCase()}`} onClick={() => cambiarDia(i, l => l.filter((_, m) => m !== j))}>
                                  <Trash2 size={16} />
                                </button>
                              </div>
                              {p.nombre.trim() && <input className="campo" placeholder="Qué incluye (opcional)" aria-label={`Qué incluye ${p.nombre}`} value={p.incluye} maxLength={200}
                                onChange={e => ponerPlato(i, j, { incluye: e.target.value })} />}
                            </div>
                          ))}
                          <div className="chips">
                            {guardados.map(x => <button key={x.id} type="button" className="chip" onClick={() => ponerGuardado(i, x)}>+ {x.nombre}</button>)}
                            <button type="button" className="chip nuevo" onClick={() => cambiarDia(i, l => [...l, platoVacio(g.tipo)])}><Plus size={13} /> {g.tipo === 'menu' ? (d.platos.some(p => p.tipo === 'menu') ? 'Otro menú completo' : 'Crear menú completo') : g.tipo === 'sopa' ? 'Otra sopa' : 'Otro seco'}</button>
                          </div>
                        </div>
                      )
                    })}
                    <div className="fila">
                      <button className="boton chico" onClick={() => { cambiar(x => ({ ...x, dias: [...x.dias.slice(0, i + 1), { platos: d.platos.map(p => ({ ...p })) }, ...x.dias.slice(i + 1)] })); setAbierto(i + 1) }}>
                        <Copy size={14} /> Duplicar día
                      </button>
                      {form.dias.length > 1 && (
                        <button className="boton chico peligro" onClick={() => { if (confirm(`¿Quitar el día ${i + 1}?`)) { cambiar(x => ({ ...x, dias: x.dias.filter((_, k) => k !== i) })); setAbierto(-1) } }}>
                          <Trash2 size={14} /> Quitar día
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>
            )
          })}
          <button className="boton grande" onClick={() => { cambiar(x => ({ ...x, dias: [...x.dias, diaVacio()] })); setAbierto(form.dias.length) }}>
            <Plus size={16} /> Agregar {fin && fin >= hoyIso ? `el ${fechaLarga(siguiente)}` : 'otro día'}
          </button>
          <details className="tarjeta ciclo-lista">
            <summary>Fecha en que empieza y domingos</summary>
            <label className="campo-etiquetado">
              <span>Empieza el</span>
              <input type="date" className="campo" value={form.inicio} onChange={e => cambiar(x => ({ ...x, inicio: e.target.value }))} />
            </label>
            <label className="interruptor-fila">
              <input type="checkbox" checked={form.salta_domingo} onChange={e => cambiar(x => ({ ...x, salta_domingo: e.target.checked }))} />
              <span>Los domingos no cuentan (no hay menú del día)</span>
            </label>
          </details>
          {!cambiado && lista.length > 0 && (
            <details className="tarjeta ciclo-lista">
              <summary>Cambiar o quitar platos guardados</summary>
              <PlatosDeHoy key={negocioId} negocioId={negocioId} alCambiar={recargar} soloLista />
            </details>
          )}
          {(cambiado || !datos?.ciclo) && (
            <div className="barra-guardar">
              <button className="boton primario grande" disabled={guardando || !cambiado} onClick={guardar}>
                {guardando ? 'Guardando…' : 'Guardar el menú'}
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}
