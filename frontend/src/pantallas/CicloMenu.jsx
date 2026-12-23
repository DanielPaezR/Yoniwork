// Menú del día en calendario: por defecto los próximos 7 días, con filtros
// para ver los de más adelante y los que ya pasaron. Cada día se guarda solo
// (ver servicios/menuDia.js), sin tocar los demás.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2, Repeat, ChevronDown, ChevronUp, Check, CloudOff, RefreshCw } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import PlatosDeHoy from '../componentes/PlatosDeHoy'
import { useDatos, useEnLinea, sesion } from '../servicios/api'
import { useBorrador, cuandoGuarde, escribirDia, guardarDias, guardarDomingo, cerrarPendientes, descartarBorrador, leFalta, rutaMenu } from '../servicios/menuDia'
import { negocioCaja } from '../servicios/caja'
import { fechaLarga, hoy } from '../utils/formato'

const platoVacio = tipo => ({ nombre: '', incluye: '', tipo })
const GRUPOS = [
  { tipo: 'menu', titulo: '🍱 Menú completo', uno: 'Menú completo' },
  { tipo: 'sopa', titulo: '🍲 Sopas', ejemplo: 'Sopa (ej. Sopa de guineo)', uno: 'Sopa' },
  { tipo: 'seco', titulo: '🍽️ Secos', ejemplo: 'Seco (ej. Carne molida)', uno: 'Seco' },
]
const esDomingo = f => new Date(f + 'T12:00:00Z').getUTCDay() === 0
const mas = (f, n) => new Date(new Date(f + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10)
const tieneMenu = platos => !!platos?.some(p => p.nombre.trim())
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
  const enLinea = useEnLinea()
  const { datos: negocios } = useDatos('/negocios')
  const restaurantes = (negocios || []).filter(n => n.tipo !== 'discoteca')
  const [elegido, setElegido] = useState(null)
  const negocioId = usuario?.negocio_id || elegido || Number(negocioCaja()) || restaurantes[0]?.id || null
  const { datos: leidos, recargar } = useDatos(negocioId ? rutaMenu(negocioId) : null)
  const [datos, setDatos] = useState(null)
  const borrador = useBorrador(negocioId)
  const [abierto, setAbierto] = useState(null) // la fecha del día abierto
  const [filtro, setFiltro] = useState('proximos') // proximos | despues | anteriores

  useEffect(() => setDatos(leidos), [leidos])
  useEffect(() => cuandoGuarde((n, r) => { if (n === negocioId) setDatos(r) }), [negocioId])
  // Al entrar y al salir se manda lo que haya quedado escrito.
  useEffect(() => {
    if (!negocioId) return
    cerrarPendientes(negocioId)
    return () => cerrarPendientes(negocioId)
  }, [negocioId])

  const lista = datos?.lista || []
  const salta = borrador?.domingo ? borrador.domingo.valor : !!datos?.ciclo?.salta_domingo
  // Lo del servidor con lo que aún está en el celular encima.
  const menus = Object.fromEntries((datos?.ciclo?.dias || []).map(d => [d.fecha, d.platos]))
  for (const [f, d] of Object.entries(borrador?.dias || {})) menus[f] = d.platos
  const platosDe = f => separar(menus[f] || [], lista)
  const cambiarDia = (fecha, f) => escribirDia(negocioId, fecha, f(platosDe(fecha)))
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
    if (g && g.secos.length && !platosDe(d).some(x => x.tipo === 'seco' && x.nombre.trim())) cambiarDia(d, l => { const n = l.filter(x => x.tipo !== 'seco' || x.nombre.trim()); ponerSecos(n, g); return n })
  }

  const hoyIso = datos?.hoy || hoy()
  const cuentan = f => !(salta && esDomingo(f))
  const conMenu = Object.keys(menus).filter(f => cuentan(f) && tieneMenu(menus[f])).sort()
  const fin = conMenu.at(-1)
  const hasta = mas(hoyIso, 7)
  // Más adelante: del día 8 al último con menú, también los que quedaron vacíos.
  const lejos = []
  for (let f = mas(hasta, 1); f <= (abierto > fin || !fin ? abierto || '' : fin); f = mas(f, 1)) if (cuentan(f)) lejos.push(f)
  const listas = {
    proximos: Array.from({ length: 8 }, (_, i) => mas(hoyIso, i)).filter(cuentan),
    despues: lejos,
    anteriores: conMenu.filter(f => f < hoyIso).reverse(),
  }
  const filtroDe = f => (f < hoyIso ? 'anteriores' : f > hasta ? 'despues' : 'proximos')
  const siguienteA = f => { let s = mas(f, 1); while (!cuentan(s)) s = mas(s, 1); return s }
  const agregar = siguienteA(fin > hasta ? fin : hasta)

  // Guarda el día abierto; a un menú completo sin sopa o sin seco le falta algo.
  function cerrar() {
    const d = abierto && borrador?.dias[abierto]
    if (d && !d.listo) {
      const m = leFalta(d.platos)
      if (m) { alert(`Al menú completo de «${m.nombre}» le falta ${m.sopa?.trim() ? 'el seco' : 'la sopa'}.`); return false }
      guardarDias(negocioId, { [abierto]: d.platos })
    }
    setAbierto(null)
    return true
  }
  const abrir = fecha => { const era = abierto; if (cerrar() && era !== fecha) setAbierto(fecha) }
  function copiar(platos, fecha) {
    if (!fecha || (conMenu.includes(fecha) && !confirm(`El ${fechaLarga(fecha)} ya tiene menú. ¿Cambiarlo por este?`)) || !cerrar()) return
    guardarDias(negocioId, { [fecha]: platos })
    setFiltro(filtroDe(fecha))
  }
  // Los menús que vienen se copian a continuación; si ya se acabaron, los de los últimos 7 días.
  function repetir() {
    if (!cerrar()) return
    const vienen = fin >= hoyIso
    const cuales = vienen ? conMenu.filter(f => f >= hoyIso) : conMenu.filter(f => f > mas(fin, -7))
    // Cada uno guarda su distancia, para respetar los días sin menú.
    const nuevos = {}
    let f = vienen ? siguienteA(fin) : cuentan(hoyIso) ? hoyIso : siguienteA(hoyIso)
    for (let o = cuales[0]; o <= cuales.at(-1); o = siguienteA(o)) { if (cuales.includes(o)) nuevos[f] = menus[o]; f = siguienteA(f) }
    const van = Object.keys(nuevos)
    if (van.at(-1) > mas(hoyIso, 90)) return alert('Ya hay menús para casi 3 meses. Repítelos más adelante.')
    if (!confirm(`Los menús del ${fechaLarga(cuales[0])} al ${fechaLarga(cuales.at(-1))} se repiten del ${fechaLarga(van[0])} al ${fechaLarga(van.at(-1))}. ¿Repetirlos?`)) return
    guardarDias(negocioId, nuevos)
    setFiltro(filtroDe(van.at(-1)))
  }
  function domingos(valor) {
    if (valor && conMenu.some(f => f >= hoyIso && esDomingo(f)) && !confirm('Hay menús puestos en domingo y se van a quitar. ¿Seguir?')) return
    if (cerrar()) guardarDomingo(negocioId, valor)
  }
  const sinTerminar = Object.entries(borrador?.dias || {}).filter(([, d]) => !d.listo).map(([f]) => f)
  const porEnviar = Object.values(borrador?.dias || {}).filter(d => d.listo).length + (borrador?.domingo ? 1 : 0)
  return (
    <>
      <Cabecera titulo="Menú del día" ayuda="ciclo" alVolver={() => { if (cerrar()) navegar(-1) }} />
      {!usuario?.negocio_id && restaurantes.length > 1 && (
        <div className="chips">
          {restaurantes.map(n => (
            <button key={n.id} className={`chip cuenta ${n.id === negocioId ? 'activo' : ''}`} style={{ '--color': n.color }}
              onClick={() => { if (cerrar()) { setElegido(n.id); setDatos(null) } }}>{n.nombre}</button>
          ))}
        </div>
      )}
      {!datos && <p className="tenue">Cargando…</p>}
      {datos && (
        <>
          <p className="tenue pequeño">Toca un día y pon menús completos, o las sopas y los secos por separado. Lo que escribas nuevo queda guardado como botón para los demás días.</p>
          <p className={`ciclo-hasta ${!fin || fin <= mas(hoyIso, 1) ? 'por-acabar' : ''}`}>
            {!fin ? 'Todavía no hay menús.' : fin < hoyIso ? `El último menú fue el ${fechaLarga(fin)}.` : fin === hoyIso ? 'Solo hay menú para hoy.' : <>Hay menú hasta el <b>{fechaLarga(fin)}</b></>}
          </p>
          {borrador?.error ? (
            <div className="ciclo-guardado error" role="alert">
              <span className="crece">No se pudo guardar: {borrador.error}</span>
              <button className="boton chico" onClick={() => { if (confirm('¿Quitar los cambios que no se pudieron guardar?')) { descartarBorrador(negocioId); setAbierto(null) } }}>Quitar</button>
            </div>
          ) : porEnviar > 0 ? (
            <p className="ciclo-guardado pendiente" role="status">{enLinea && !borrador.sinRed ? <><RefreshCw size={15} /> Guardando…</> : <><CloudOff size={15} /> Sin señal: quedó en este celular y se guarda solo cuando vuelva.</>}</p>
          ) : sinTerminar.length > 0 && !abierto ? (
            <p className="ciclo-guardado pendiente" role="status">Falta terminar el menú del {fechaLarga(sinTerminar[0])}.</p>
          ) : !abierto && fin && <p className="ciclo-guardado" role="status"><Check size={15} /> Todo guardado</p>}
          <div className="chips ciclo-filtros" role="tablist">
            {[['proximos', 'Próximos 7 días'], ['despues', 'Más adelante'], ['anteriores', 'Anteriores']].map(([k, t]) => {
              const n = k === 'proximos' ? 0 : listas[k].filter(f => conMenu.includes(f)).length
              return <button key={k} role="tab" aria-selected={filtro === k} className={`chip ${filtro === k ? 'activo' : ''}`} onClick={() => { if (cerrar()) setFiltro(k) }}>{t}{n > 0 && ` (${n})`}</button>
            })}
          </div>
          {!listas[filtro].length && <p className="tenue centrado">{filtro === 'despues' ? 'Aún no hay menús para más adelante.' : 'No hay menús de días anteriores.'}</p>}

          <datalist id="sopas-guardadas">{lista.filter(x => x.tipo === 'sopa').map(x => <option key={x.id} value={x.nombre} />)}</datalist>
          <datalist id="secos-guardados">{lista.filter(x => x.tipo === 'seco').map(x => <option key={x.id} value={x.nombre} />)}</datalist>
          {listas[filtro].map(fecha => {
            const platos = platosDe(fecha)
            const esHoy = fecha === hoyIso
            const abiertoAqui = abierto === fecha
            const cuando = esHoy ? 'Hoy' : fecha === mas(hoyIso, 1) ? 'Mañana' : null
            const resumen = GRUPOS.map(g => [g, platos.filter(p => p.tipo === g.tipo && p.nombre.trim()).map(p => p.nombre)]).filter(([, l]) => l.length)
            return (
              <section key={fecha} className={`tarjeta ciclo-dia ${esHoy ? 'hoy' : ''} ${fecha < hoyIso ? 'pasado' : ''} ${tieneMenu(platos) || abiertoAqui ? '' : 'vacio-dia'}`}>
                <button className="ciclo-dia-cabeza" aria-expanded={abiertoAqui} onClick={() => abrir(fecha)}>
                  <b className="ciclo-num">{Number(fecha.slice(8))}</b>
                  <span className="crece">
                    <strong>{cuando ? `${cuando} · ` : ''}{fechaLarga(fecha)}</strong>
                    {!abiertoAqui && (resumen.length ? resumen.map(([g, l]) => <small key={g.tipo}>{g.titulo.split(' ')[0]} {l.join(' · ')}</small>) : <small>Sin menú · toca para crearlo</small>)}
                  </span>
                  {abiertoAqui ? <ChevronUp size={18} /> : tieneMenu(platos) ? <ChevronDown size={18} /> : <Plus size={18} />}
                </button>
                {abiertoAqui && (
                  <div className="ciclo-platos">
                    {GRUPOS.map(g => {
                      const guardados = lista.filter(x => x.tipo === g.tipo && !x.fijo && !platos.some(p => igual(p.nombre, x.nombre)))
                      return (
                        <div key={g.tipo} className="ciclo-grupo">
                          <h3>{g.titulo}</h3>
                          {(datos?.fijos || []).some(f => f.tipo === g.tipo) && <p className="tenue pequeño ciclo-fijos">📌 Todos los días: <b>{datos.fijos.filter(f => f.tipo === g.tipo).map(f => f.nombre).join(' · ')}</b></p>}
                          {platos.map((p, j) => p.tipo === g.tipo && (
                            <div key={j} className="ciclo-plato">
                              <div className="fila">
                                {g.tipo === 'menu' ? (
                                  <div className="crece ciclo-menu">
                                    <input className="campo" list="sopas-guardadas" placeholder="🍲 Sopa (ej. Sopa de guineo)" aria-label="Sopa del menú" value={p.sopa || ''} maxLength={80} onChange={e => ponerMenu(fecha, j, { sopa: e.target.value })} />
                                    <input className="campo" list="secos-guardados" placeholder="🍽️ Seco (ej. Carne molida)" aria-label="Seco del menú" value={p.seco || ''} maxLength={50} onChange={e => ponerMenu(fecha, j, { seco: e.target.value })} />
                                  </div>
                                ) : <input className="campo crece" placeholder={g.ejemplo} aria-label={g.uno} value={p.nombre} maxLength={80}
                                  onChange={e => ponerPlato(fecha, j, { nombre: e.target.value })} onBlur={() => alEscribir(fecha, p)} />}
                                <button className="icono" aria-label={`Quitar ${p.nombre || g.uno.toLowerCase()}`} onClick={() => cambiarDia(fecha, l => l.filter((_, m) => m !== j))}>
                                  <Trash2 size={16} />
                                </button>
                              </div>
                              {p.nombre.trim() && <input className="campo" placeholder="Qué incluye (opcional)" aria-label={`Qué incluye ${p.nombre}`} value={p.incluye} maxLength={200}
                                onChange={e => ponerPlato(fecha, j, { incluye: e.target.value })} />}
                            </div>
                          ))}
                          <div className="chips">
                            {guardados.map(x => <button key={x.id} type="button" className="chip" onClick={() => ponerGuardado(fecha, x)}>+ {x.nombre}</button>)}
                            <button type="button" className="chip nuevo" onClick={() => cambiarDia(fecha, l => [...l, platoVacio(g.tipo)])}><Plus size={13} /> {g.tipo === 'menu' ? (platos.some(p => p.tipo === 'menu') ? 'Otro menú completo' : 'Crear menú completo') : g.tipo === 'sopa' ? 'Otra sopa' : 'Otro seco'}</button>
                          </div>
                        </div>
                      )
                    })}
                    <div className="fila">
                      {tieneMenu(platos) && <>
                        <select className="campo ciclo-copiar" aria-label="Copiar este menú a otro día" value="" onChange={e => copiar(platos, e.target.value)}>
                          <option value="">Copiar a otro día…</option>
                          {Array.from({ length: 15 }, (_, k) => mas(hoyIso, k)).filter(f => f !== fecha && cuentan(f)).map(f => <option key={f} value={f}>{fechaLarga(f)}{conMenu.includes(f) ? ' (ya tiene)' : ''}</option>)}
                        </select>
                        <button className="boton chico peligro" onClick={() => { if (confirm(`¿Quitar el menú del ${fechaLarga(fecha)}?`)) { setAbierto(null); guardarDias(negocioId, { [fecha]: [] }) } }}>
                          <Trash2 size={14} /> Quitar
                        </button>
                      </>}
                    </div>
                    <button className="boton primario grande" onClick={cerrar}>Guardar el {fechaLarga(fecha)}</button>
                  </div>
                )}
              </section>
            )
          })}
          {filtro === 'despues' && <button className="boton grande" onClick={() => abrir(agregar)}><Plus size={16} /> Agregar el {fechaLarga(agregar)}</button>}
          {fin && filtro !== 'anteriores' && <button className="boton grande" onClick={repetir}><Repeat size={16} /> {fin >= hoyIso ? 'Repetir los que vienen' : 'Repetir los últimos menús'}</button>}
          {!abierto && lista.length > 0 && (
            <details className="tarjeta ciclo-lista">
              <summary>Cambiar o quitar platos guardados</summary>
              <PlatosDeHoy key={negocioId} negocioId={negocioId} alCambiar={recargar} soloLista />
            </details>
          )}
          <label className="interruptor-fila ciclo-domingos">
            <input type="checkbox" checked={salta} onChange={e => domingos(e.target.checked)} />
            <span>Los domingos no hay menú del día</span>
          </label>
        </>
      )}
    </>
  )
}
