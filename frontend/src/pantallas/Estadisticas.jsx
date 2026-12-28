// Estadísticas de Yoni: cómo va cada negocio, contado en palabras y con
// gráficos sencillos. Los cálculos vienen listos del servidor.
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, TrendingUp, TrendingDown, CircleAlert, Info, Pencil, Target } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import SelectorNegocio, { useNegocio } from '../componentes/SelectorNegocio'
import { Columnas, BarrasLista } from '../componentes/Graficos'
import { Hoja } from '../componentes/InventarioHojas'
import { useDatos, pedir } from '../servicios/api'
import { pesos, pesosCorto, aNumero, conPuntos, hace, fechaCorta, fechaLarga } from '../utils/formato'

const PERIODOS = [['semana', 'Semana'], ['mes', 'Mes'], ['trimestre', '3 meses'], ['ano', 'Año']]
const VISTAS = [['resumen', '¿Cómo voy?'], ['ventas', 'Ventas'], ['platos', 'Platos'], ['ganancia', 'Ganancia'], ['control', 'Control']]
const METODOS = { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta', fiado: 'Fiado' }
const MES = f => new Date(f + 'T12:00:00Z').toLocaleDateString('es-CO', { timeZone: 'UTC', month: 'long' })
const mayuscula = t => t.charAt(0).toUpperCase() + t.slice(1)
const horaCorta = h => `${h % 12 || 12} ${h < 12 ? 'a. m.' : 'p. m.'}`
const porciento = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : 0)
const cambioDe = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null)

export default function Estadisticas() {
  const [params, setParams] = useSearchParams()
  const sel = useNegocio({ conTodos: true })
  const poner = c => setParams(p => { const n = new URLSearchParams(p); for (const [k, v] of Object.entries(c)) v ? n.set(k, v) : n.delete(k); return n }, { replace: true })
  const periodo = PERIODOS.some(([k]) => k === params.get('periodo')) ? params.get('periodo') : 'mes'
  const vista = VISTAS.some(([k]) => k === params.get('ver')) ? params.get('ver') : 'resumen'
  const ref = params.get('ref')
  const { datos: e, error, desdeCache, en, recargar } = useDatos(`/estadisticas?periodo=${periodo}${sel.id ? `&negocio_id=${sel.id}` : ''}${ref ? `&ref=${ref}` : ''}`)

  return (
    <>
      <Cabecera titulo="Estadísticas" ayuda="estadisticas" />
      <SelectorNegocio de={sel} />
      <div className="segmentos cuatro">
        {PERIODOS.map(([k, t]) => <button key={k} className={`segmento ${periodo === k ? 'activo' : ''}`} onClick={() => poner({ periodo: k, ref: null })}>{t}</button>)}
      </div>
      {e && (
        <div className="est-periodo">
          <button className="icono" aria-label="Periodo anterior" disabled={!e.inicio || e.rango.desde <= e.inicio} onClick={() => poner({ ref: e.rango.previo })}><ChevronLeft size={20} /></button>
          <div><strong>{mayuscula(e.rango.titulo)}</strong><small>{e.rango.desde !== e.rango.hasta && `${fechaCorta(e.rango.desde)} al `}{fechaCorta(e.rango.hasta)}{e.rango.en_curso ? ' · va en curso' : ''}</small></div>
          <button className="icono" aria-label="Periodo siguiente" disabled={!e.rango.siguiente} onClick={() => poner({ ref: e.rango.siguiente })}><ChevronRight size={20} /></button>
        </div>
      )}
      <div className="est-vistas" role="tablist">
        {VISTAS.map(([k, t]) => <button key={k} role="tab" aria-selected={vista === k} className={vista === k ? 'activo' : ''} onClick={() => poner({ ver: k })}>{t}</button>)}
      </div>

      {desdeCache && en && <p className="aviso">Sin señal: mostrando datos de {hace(en)}</p>}
      {!e && <p className="tenue centrado">{error || 'Cargando…'}</p>}
      {e && !e.inicio && <div className="vacio"><h2>Todavía no hay ventas</h2><p>Cuando se cobre la primera cuenta empiezan a salir los datos.</p></div>}
      {e?.inicio && <Vista key={`${vista}-${e.rango.desde}-${sel.id}`} vista={vista} e={e} recargar={recargar} irA={k => poner({ ver: k })} />}
    </>
  )
}

function Vista({ vista, ...p }) {
  const V = { resumen: Resumen, ventas: Ventas, platos: Platos, ganancia: Ganancia, control: Control }[vista]
  return <V {...p} />
}

const seriesDe = e => e.negocios.map(n => ({ nombre: n.nombre, color: n.color }))
const Tarjeta = ({ titulo, sub, children }) => <section className="tarjeta est-tarjeta"><h3>{titulo}</h3>{sub && <p className="tenue pequeño">{sub}</p>}{children}</section>
const Nada = ({ children = 'No hay datos en este periodo.' }) => <p className="tenue">{children}</p>

// Flecha con el cambio. Para los gastos, subir es malo.
function Cambio({ a, b, alReves }) {
  const c = cambioDe(a, b)
  if (c === null) return <span className="tenue">—</span>
  if (!c) return <span className="tenue">igual</span>
  const Icono = c > 0 ? TrendingUp : TrendingDown
  return <span className={`variacion ${(c > 0) !== !!alReves ? 'sube' : 'baja'}`}><Icono size={13} /> {Math.abs(c)}%</span>
}

// ==================== ¿Cómo voy? ====================
const ICONO_FRASE = { bien: TrendingUp, mal: TrendingDown, ojo: CircleAlert, info: Info }

function Resumen({ e, recargar }) {
  return (
    <>
      <section className="tarjeta periodo">
        <div><small>Vendió</small><strong>{pesosCorto(e.total.actual.ventas)}</strong></div>
        <div><small>Gastó</small><strong className="negativo">{pesosCorto(e.total.actual.gastos)}</strong></div>
        <div><small>{e.total.actual.ganancia < 0 ? 'Faltó' : 'Le quedó'}</small><strong className={e.total.actual.ganancia < 0 ? 'negativo' : 'positivo'}>{pesosCorto(e.total.actual.ganancia)}</strong></div>
      </section>

      <section className="tarjeta frases">
        {e.frases.map(f => { const I = ICONO_FRASE[f.tono]; return <p key={f.texto} className={`frase ${f.tono}`}><I size={17} /><span>{f.texto}</span></p> })}
      </section>

      {e.mirar.length > 0 && (
        <section className="tarjeta frases">
          <h3>Para mirar</h3>
          {e.mirar.map(m => {
            const cuerpo = <><CircleAlert size={17} /><span className="crece">{m.texto}</span>{m.url && <ChevronRight size={16} className="tenue" />}</>
            return m.url
              ? <Link key={m.texto} to={m.url} className="frase ojo" onClick={() => { if (m.negocio_id) try { localStorage.setItem('negocio_caja', m.negocio_id) } catch {} }}>{cuerpo}</Link>
              : <p key={m.texto} className="frase ojo">{cuerpo}</p>
          })}
        </section>
      )}

      <Comparacion e={e} />
      {e.rango.periodo === 'mes' && <Metas e={e} recargar={recargar} />}
    </>
  )
}

function Comparacion({ e }) {
  const { comparado: a, anterior: b } = e.total
  if (e.comparacion === 'empieza') return <Tarjeta titulo={`Contra ${e.rango.anterior.titulo}`}><Nada>Hoy es el primer día: se compara cuando cierren las cajas.</Nada></Tarjeta>
  if (e.comparacion === 'sin_datos') return (
    <Tarjeta titulo={`Contra ${e.rango.anterior.titulo}`}><Nada>Todavía no se usaba la app, así que no hay con qué comparar. Hay datos desde el {fechaLarga(e.inicio, { dia: false })}.</Nada></Tarjeta>
  )
  const filas = [['Ventas', 'ventas', pesosCorto], ['Gastos', 'gastos', pesosCorto, true], ['Le quedó', 'ganancia', pesosCorto], ['Cuentas cobradas', 'cuentas', n => n], ['Gasto promedio por cuenta', 'promedio', pesosCorto]]
  const completo = e.comparacion === 'completo'
  return (
    <Tarjeta titulo={`Contra ${e.rango.anterior.titulo}`} sub={`Los mismos días: del ${fechaCorta(e.rango.desde)} al ${fechaCorta(e.rango.comparado)} contra del ${fechaCorta(e.rango.anterior.desde)} al ${fechaCorta(e.rango.anterior.hasta)}.`}>
      <table className="est-tabla">
        <thead><tr><th /><th>Ahora</th><th>Antes</th>{completo && <th>Cambio</th>}</tr></thead>
        <tbody>
          {filas.map(([t, k, f, alReves]) => (
            <tr key={k}><td>{t}</td><td><b>{f(a[k])}</b></td><td>{f(b[k])}</td>{completo && <td><Cambio a={a[k]} b={b[k]} alReves={alReves} /></td>}</tr>
          ))}
        </tbody>
      </table>
      {!completo && <p className="tenue pequeño">De {e.rango.anterior.titulo} no hay datos completos ({e.negocios.filter(n => n.comparacion !== 'completo').map(n => `${n.nombre}: ${n.inicio ? `desde el ${fechaLarga(n.inicio, { dia: false })}` : 'sin ventas'}`).join('; ')}), así que todavía no se calcula el cambio.</p>}
    </Tarjeta>
  )
}

function Metas({ e, recargar }) {
  const [editar, setEditar] = useState(null)
  const conRitmo = (e.proyeccion || []).map(p => ({ ...p, n: e.negocios.find(x => x.id === p.id) }))
  return (
    <>
      {conRitmo.length > 0 && (
        <Tarjeta titulo="A este ritmo" sub="Cálculo aproximado con lo que se ha vendido cada día de la semana en el último mes.">
          {conRitmo.map(p => <p key={p.id} className="fila-negocio"><span className="punto" style={{ background: p.n.color }} /><span className="crece">{p.n.nombre} cerraría {e.rango.titulo} vendiendo cerca de</span><strong>{pesosCorto(p.ventas)}</strong></p>)}
        </Tarjeta>
      )}
      <Tarjeta titulo="Metas del mes">
        {e.negocios.map(n => (
          <div key={n.id} className="est-meta">
            <div className="fila-titulo"><span><span className="punto" style={{ background: n.color }} /> <b>{n.nombre}</b></span>
              <button className="boton chico" onClick={() => setEditar(n)}>{n.metas.ventas_mes || n.metas.ganancia_mes ? <><Pencil size={13} /> Cambiar</> : <><Target size={14} /> Poner meta</>}</button></div>
            {[['ventas_mes', 'ventas', 'Ventas'], ['ganancia_mes', 'ganancia', 'Ganancia']].filter(([k]) => n.metas[k]).map(([k, campo, t]) => {
              const va = n.actual[campo], meta = n.metas[k], p = porciento(va, meta)
              return (
                <div key={k} className="barra-fila">
                  <div className="barra-texto"><span>{t}: {pesosCorto(va)} de {pesosCorto(meta)}</span><strong>{p}%</strong></div>
                  <div className="barra"><div className="barra-lleno" style={{ width: `${Math.max(0, Math.min(100, p))}%`, background: p >= 100 ? 'var(--positivo)' : 'var(--primario-oscuro)' }} /></div>
                  <small className="tenue">{va >= meta ? '¡Meta cumplida!' : `Faltan ${pesos(meta - va)}`}</small>
                </div>
              )
            })}
          </div>
        ))}
      </Tarjeta>
      {editar && <EditarMeta n={editar} alCerrar={() => setEditar(null)} alGuardar={() => { setEditar(null); recargar() }} />}
    </>
  )
}

function EditarMeta({ n, alCerrar, alGuardar }) {
  const [metas, setMetas] = useState({ ventas_mes: n.metas.ventas_mes || 0, ganancia_mes: n.metas.ganancia_mes || 0 })
  const [enviando, setEnviando] = useState(false)
  async function guardar(ev) {
    ev.preventDefault(); setEnviando(true)
    try { await pedir('PUT', `/estadisticas/metas/${n.id}`, metas); alGuardar() }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar la meta.' : e.message); setEnviando(false) }
  }
  const campo = (k, t) => (
    <label className="etiqueta-campo">{t}
      <input className="campo" inputMode="numeric" placeholder="Sin meta" value={metas[k] ? '$ ' + conPuntos(metas[k]) : ''} onChange={ev => setMetas(m => ({ ...m, [k]: aNumero(ev.target.value) }))} />
    </label>
  )
  return (
    <Hoja titulo={`Metas de ${n.nombre}`} alCerrar={alCerrar}>
      <p className="tenue">Cuánto quieres vender y cuánto quieres que te quede cada mes. Déjalo vacío si no quieres esa meta.</p>
      <form onSubmit={guardar}>
        {campo('ventas_mes', 'Vender en el mes')}
        {campo('ganancia_mes', 'Que quede en el mes')}
        <button className="boton primario grande" disabled={enviando}>Guardar</button>
      </form>
    </Hoja>
  )
}

// ==================== Ventas ====================
function Ventas({ e }) {
  const series = seriesDe(e)
  const [porHora, setPorHora] = useState(null)
  const suma = x => x.reduce((a, b) => a + b, 0)
  const grupos = e.serie.map(s => ({
    clave: s.desde, valores: s.valores,
    titulo: e.rango.periodo === 'ano' ? mayuscula(MES(s.desde)) : s.desde === s.hasta ? fechaLarga(s.desde) : `${fechaCorta(s.desde)} al ${fechaCorta(s.hasta)}`,
    corto: e.rango.periodo === 'ano' ? MES(s.desde).slice(0, 3) : e.rango.periodo === 'trimestre' ? fechaCorta(s.desde) : e.rango.periodo === 'semana' ? fechaLarga(s.desde).slice(0, 3) : String(Number(s.desde.slice(8))),
  }))
  const totalTipos = suma(e.tipos.map(t => t.total)), totalMetodos = suma(e.metodos.map(t => t.total))
  const verHoras = porHora ?? e.negocios[0]?.id
  const kHora = e.negocios.findIndex(n => n.id === verHoras)
  const pico = e.horas.reduce((a, h) => (!a || h.negocios[kHora] > a.negocios[kHora] ? h : a), null)
  return (
    <>
      <Tarjeta titulo={`Ventas por ${{ semana: 'día', mes: 'día', trimestre: 'semana', ano: 'mes' }[e.rango.periodo]}`} sub="Toca una columna para ver cuánto fue.">
        <Columnas grupos={grupos} series={series} apiladas nombre="Ventas en el periodo" />
      </Tarjeta>

      {e.rango.periodo !== 'semana' && e.negocios.map((n, k) => {
        const dias = e.semana.map(d => ({ nombre: d.nombre, ...d.negocios[k] })).filter(d => d.dias)
        if (!dias.length) return null
        const orden = [...dias].sort((a, b) => b.promedio - a.promedio)
        return (
          <Tarjeta key={n.id} titulo={`Los días de ${n.nombre}`} sub={dias.length > 1 ? `El mejor es el ${orden[0].nombre} y el más flojo, el ${orden[orden.length - 1].nombre}. Es el promedio de los días que abrió.` : 'Promedio de los días que abrió.'}>
            <BarrasLista filas={dias.map(d => ({ nombre: mayuscula(d.nombre), valor: d.promedio, texto: pesosCorto(d.promedio), nota: `${d.dias} ${d.dias === 1 ? 'día' : 'días'}`, color: n.color }))} />
          </Tarjeta>
        )
      })}

      <Tarjeta titulo="Horas más movidas" sub={pico?.negocios[kHora] ? `A las ${horaCorta(pico.hora)} es cuando más cuentas se abren.` : null}>
        {e.negocios.length > 1 && <div className="chips">{e.negocios.map(n => <button key={n.id} className={`chip cuenta ${verHoras === n.id ? 'activo' : ''}`} style={{ '--color': n.color }} onClick={() => setPorHora(n.id)}>{n.nombre}</button>)}</div>}
        {pico?.negocios[kHora]
          ? <Columnas key={verHoras} nombre="Cuentas por hora" formato={n => `${n} ${n === 1 ? 'cuenta' : 'cuentas'}`} eje={n => (Number.isInteger(n) ? n : '')} series={[series[kHora]]}
              grupos={e.horas.map(h => ({ clave: h.hora, titulo: `De ${horaCorta(h.hora)} a ${horaCorta((h.hora + 1) % 24)}`, corto: `${h.hora % 12 || 12}${h.hora < 12 ? 'am' : 'pm'}`, valores: [h.negocios[kHora]] }))} />
          : <Nada />}
      </Tarjeta>

      <Tarjeta titulo="De dónde vienen los pedidos" sub={e.total.actual.cuentas ? `Cada cuenta deja en promedio ${pesos(e.total.actual.promedio)}.` : null}>
        {e.tipos.length ? <BarrasLista filas={e.tipos.map(t => ({ nombre: t.nombre, valor: t.total, texto: `${pesosCorto(t.total)} · ${porciento(t.total, totalTipos)}%`, nota: `${t.cuentas} de ${pesosCorto(t.total / t.cuentas)}` }))} /> : <Nada />}
      </Tarjeta>

      <Tarjeta titulo="Cómo pagan">
        {e.metodos.length ? <BarrasLista filas={e.metodos.map(t => ({ nombre: METODOS[t.nombre] || t.nombre, valor: t.total, texto: `${pesosCorto(t.total)} · ${porciento(t.total, totalMetodos)}%` }))} /> : <Nada />}
      </Tarjeta>
    </>
  )
}

// ==================== Platos ====================
function Platos({ e }) {
  const [orden, setOrden] = useState('por_cantidad')
  const [todos, setTodos] = useState(false)
  const p = e.platos
  const de = id => (e.negocios.length > 1 ? e.negocios.find(n => n.id === id)?.nombre : null)
  const colorDe = id => e.negocios.find(n => n.id === id)?.color
  const cambios = (titulo, sub, lista, clase) => lista.length > 0 && (
    <Tarjeta titulo={titulo} sub={sub}>
      {lista.map(x => <div key={x.id} className="plato-top"><span className="crece">{x.nombre}{de(x.negocio_id) && <small className="tenue"> · {de(x.negocio_id)}</small>}</span><span className="tenue">{x.antes} → {x.ahora}</span><strong className={clase}>{x.cambio > 0 ? '+' : '−'}{Math.abs(x.cambio)}</strong></div>)}
    </Tarjeta>
  )
  if (!p.por_cantidad.length) return <Tarjeta titulo="Platos y bebidas"><Nada /></Tarjeta>
  return (
    <>
      <Tarjeta titulo="Lo que más se vende" sub={orden === 'por_plata' ? `${p.por_plata[0].nombre} trae ${porciento(p.por_plata[0].total, p.total)} de cada 100 pesos vendidos.` : `De ${p.por_cantidad[0].nombre} han salido ${p.por_cantidad[0].cantidad}.`}>
        <div className="segmentos dos">
          <button className={`segmento ${orden === 'por_cantidad' ? 'activo' : ''}`} onClick={() => setOrden('por_cantidad')}>Por cantidad</button>
          <button className={`segmento ${orden === 'por_plata' ? 'activo' : ''}`} onClick={() => setOrden('por_plata')}>Por plata</button>
        </div>
        <BarrasLista puestos filas={p[orden].map(x => ({ clave: x.id, nombre: x.nombre, color: colorDe(x.negocio_id), valor: orden === 'por_plata' ? x.total : x.cantidad, texto: orden === 'por_plata' ? pesosCorto(x.total) : x.cantidad, nota: orden === 'por_plata' ? `${x.cantidad} vendidos` : pesosCorto(x.total) }))} />
      </Tarjeta>
      {[['Sopas del menú del día', p.sopas], ['Secos del menú del día', p.secos]].map(([t, l]) => l.length > 0 && (
        <Tarjeta key={t} titulo={t} sub={`Lo que más piden: ${l[0].nombre}.`}>
          <BarrasLista filas={l.map(x => ({ nombre: x.nombre, valor: x.cantidad, texto: x.cantidad }))} />
        </Tarjeta>
      ))}
      {cambios('Están subiendo', `Vendidos en ${e.rango.anterior.titulo} y ahora, en los mismos días.`, p.suben, 'positivo')}
      {cambios('Están bajando', `Vendidos en ${e.rango.anterior.titulo} y ahora, en los mismos días.`, p.bajan, 'negativo')}
      {!p.suben.length && !p.bajan.length && e.comparacion !== 'completo' && <Tarjeta titulo="Los que suben y los que bajan"><Nada>Aparecen cuando haya un periodo anterior completo para comparar.</Nada></Tarjeta>}
      {p.quietos.length > 0 && (
        <Tarjeta titulo="Casi no se venden" sub={`${p.quietos_total} ${p.quietos_total === 1 ? 'producto de la carta se vendió' : 'productos de la carta se vendieron'} dos veces o menos. Mira si vale la pena dejarlos.`}>
          {p.quietos.slice(0, todos ? 15 : 5).map(x => <div key={x.id} className="plato-top"><span className="crece">{x.nombre}{de(x.negocio_id) && <small className="tenue"> · {de(x.negocio_id)}</small>}</span><span className="tenue">{x.cantidad ? `${x.cantidad} ${x.cantidad === 1 ? 'vez' : 'veces'}` : 'ninguno'}</span></div>)}
          {!todos && p.quietos.length > 5 && <button className="chip" onClick={() => setTodos(true)}>Ver más</button>}
        </Tarjeta>
      )}
    </>
  )
}

// ==================== Ganancia ====================
function Ganancia({ e }) {
  const b = e.balance
  const linea = (t, v, clase) => <div className={clase}><span>{t}</span><span>{v < 0 ? '−' : ''}{pesos(Math.abs(v))}</span></div>
  return (
    <>
      {e.negocios.map(n => {
        const a = n.actual
        return (
          <Tarjeta key={n.id} titulo={<><span className="punto" style={{ background: n.color }} /> {n.nombre}</>}>
            <div className="cuadre">
              {linea('Vendió', a.ventas)}
              {a.otros > 0 && linea('Otros ingresos (reservas, sobrantes…)', a.otros)}
              {linea('Gastó', -a.gastos)}
              {linea(a.ganancia < 0 ? 'Le faltó' : 'Le quedó', a.ganancia, `total ${a.ganancia < 0 ? 'negativo' : 'positivo'}`)}
            </div>
            {n.comparacion === 'completo' && <p className="tenue pequeño">En {e.rango.anterior.titulo}, a esta altura: {pesos(n.anterior.ganancia)}.</p>}
          </Tarjeta>
        )
      })}

      <Tarjeta titulo="Lo que quedó cada mes" sub="Después de restar los gastos anotados.">
        <Columnas series={seriesDe(e)} nombre="Ganancia por mes"
          grupos={e.meses.map(m => ({ clave: m.mes, titulo: `${mayuscula(MES(m.mes))} ${m.mes.slice(0, 4)}${m.en_curso ? ' (va en curso)' : ''}`, corto: MES(m.mes).slice(0, 3), valores: m.negocios.map(x => x.ganancia) }))} />
      </Tarjeta>

      <Tarjeta titulo="¿En qué se va la plata?" sub={e.gastos[0] ? `De cada 100 pesos gastados, ${porciento(e.gastos[0].total, e.total.actual.gastos)} se fueron en ${e.gastos[0].nombre.toLowerCase()}.` : null}>
        {e.gastos.length ? <BarrasLista color="var(--negativo)" filas={e.gastos.map(g => ({ nombre: g.nombre, valor: g.total, texto: pesosCorto(g.total), nota: e.comparacion === 'completo' ? (g.antes ? `antes ${pesosCorto(g.antes)}` : 'antes nada') : null }))} /> : <Nada>No hay gastos anotados en este periodo.</Nada>}
      </Tarjeta>

      {b && (
        <Tarjeta titulo="Balance general" sub="Aquí sí entran tus retiros y lo que no es de ningún negocio.">
          <div className="cuadre">
            {linea('Lo que dejaron los negocios', b.ganancia)}
            {b.ingresos_generales > 0 && linea('Ingresos sin negocio', b.ingresos_generales)}
            {b.generales > 0 && linea('Gastos sin negocio', -b.generales)}
            {b.aportes > 0 && linea('Aportes de socios', b.aportes)}
            {linea('Retiros de socios', -b.retiros)}
            {linea('Queda', b.queda, `total ${b.queda < 0 ? 'negativo' : 'positivo'}`)}
          </div>
        </Tarjeta>
      )}
      <p className="tenue pequeño centrado">Lo fiado cuenta como venta el día en que se vendió. Las propinas son del equipo y no se suman.</p>
    </>
  )
}

// ==================== Control ====================
function Control({ e }) {
  const c = e.control
  const nombre = id => e.negocios.find(n => n.id === id)?.nombre
  return (
    <>
      <Tarjeta titulo="Cierres de caja" sub={c.cajas.length ? `Faltaron ${pesos(c.faltantes)} y sobraron ${pesos(c.sobrantes)}.` : 'Todas las cajas cuadraron.'}>
        {c.cajas.map(x => <div key={x.id} className="fila-negocio"><span className="crece">{fechaLarga(x.dia)} <small className="tenue">· {nombre(x.negocio_id)}</small></span><strong className={x.diferencia < 0 ? 'negativo' : 'aviso-texto'}>{x.diferencia < 0 ? 'faltaron' : 'sobraron'} {pesos(Math.abs(x.diferencia))}</strong></div>)}
      </Tarjeta>
      <Tarjeta titulo="Cuentas anuladas" sub={c.anuladas.cantidad ? `${c.anuladas.cantidad} con platos pedidos, por ${pesos(c.anuladas.total)}.` : 'Ninguna con platos pedidos.'}>
        {c.anuladas.lista.map(x => <div key={x.id} className="est-anulada"><div className="fila-titulo"><span><b>{/^\d+$/.test(x.donde) ? `Mesa ${x.donde}` : x.donde}</b> <small className="tenue">· {fechaCorta(x.dia)}{x.por ? ` · ${x.por}` : ''}</small></span><strong>{pesos(x.total)}</strong></div>{x.motivo && <small className="tenue">{x.motivo}</small>}</div>)}
      </Tarjeta>
      <Tarjeta titulo="Descuentos" sub={c.descuentos.cantidad ? `Se descontaron ${pesos(c.descuentos.total)} en ${c.descuentos.cantidad} ${c.descuentos.cantidad === 1 ? 'cuenta' : 'cuentas'}.` : 'No se hicieron descuentos.'} />
      <Tarjeta titulo="Lo que deben los clientes" sub={c.fiado.clientes ? `Hoy ${c.fiado.clientes === 1 ? 'un cliente debe' : `${c.fiado.clientes} clientes deben`} ${pesos(c.fiado.total)}. Primero, los que llevan más tiempo sin abonar.` : 'Hoy nadie debe.'}>
        {c.fiado.lista.map(x => <Link key={x.id} to={`/clientes?c=${x.id}`} className="fila-negocio"><span className="crece">{x.nombre} <small className="tenue">· {x.dias === 0 ? (x.ha_abonado ? 'abonó hoy' : 'fiado hoy') : `${x.dias} ${x.dias === 1 ? 'día' : 'días'} sin abonar`}</small></span><strong className="negativo">{pesos(x.saldo)}</strong></Link>)}
      </Tarjeta>
    </>
  )
}
