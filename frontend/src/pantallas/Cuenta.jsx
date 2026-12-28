import { useEffect, useMemo, useState } from 'react'
import Cabecera from '../componentes/Cabecera'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { Minus, Plus, Search, Clock, Trash2, Wallet, CalendarHeart, QrCode, ChefHat, Send, Check, Maximize2, X, Pencil, ShoppingCart, UtensilsCrossed, ChevronDown, ArrowLeftRight, Bike, Bell, Receipt, Lock } from 'lucide-react'
import { escribir, uuid, pedir, sesion, useDatos } from '../servicios/api'
import { useCaja, refCuenta, refItem, totalDe } from '../servicios/caja'
import { tieneOpciones, textoOpciones, claveLinea, generalesDe, sinPrecio, eleccionDe, armar, gruposDe, tituloPlato, jarraDe, precioPartes, bebidasPorNombre, adicionalesDe, esJarra, esBebidaExtra, completoDe, nombreMenu } from '../servicios/platos'
import { pesos, pesosCorto } from '../utils/formato'
import Cobrar from '../componentes/Cobrar'
import ElegirPlato from '../componentes/ElegirPlato'
import { DatosDomicilio } from '../componentes/Domicilios'
import HoraEntrega from '../componentes/HoraEntrega'
import { Hoja } from '../componentes/InventarioHojas'
import { DetalleCuenta } from '../componentes/DetalleCuenta'
import BotonPlato from '../componentes/BotonPlato'

const minDesde = f => Math.max(0, Math.floor((Date.now() - new Date(f)) / 60000))

const MINUTOS_CAMBIO = 10 // lo mismo que el servidor (rutas/caja.js)

// Lo que el mesero va anotando antes de mandarlo a cocina queda guardado en
// el teléfono: si se cierra la app o se va la señal, no se pierde.
function useBorrador(clave, vacio = []) {
  const k = clave
  const [lineas, setLineas] = useState(() => { try { return JSON.parse(localStorage.getItem(k)) || vacio } catch { return vacio } })
  useEffect(() => { try { Object.keys(lineas).length ? localStorage.setItem(k, JSON.stringify(lineas)) : localStorage.removeItem(k) } catch {} }, [k, lineas])
  return [lineas, setLineas]
}

// Adiciones que se toman (las mismas que la cocina ve como bebida).
const SE_TOMA = /^(chocolate|caf[eé]|tinto|arom[aá]tica|aguapanela|jugo|gaseosa|agua |t[eé] |vaso de leche|milo)/i

export default function Cuenta() {
  const { ref } = useParams()
  const [params] = useSearchParams()
  const negocioId = Number(params.get('negocio'))
  const caja = useCaja(negocioId)
  const { datos: negocios } = useDatos('/negocios')
  // En el restaurante las gaseosas también las ve la cocina (en la discoteca salen de la barra).
  const esDisco = negocios?.find(n => n.id === negocioId)?.tipo === 'discoteca'
  const navegar = useNavigate()
  const [buscar, setBuscar] = useState('')
  const [categoria, setCategoria] = useState(null)
  const esMesero = sesion.usuario()?.rol === 'mesero' // toma pedidos pero no cobra
  const [cobrando, setCobrando] = useState(params.get('cobrar') === '1' && !esMesero)
  // Dos secciones, como el carrito del ERP: "Platos" (escoger) y "Pedido"
  // (todo el recuento, los detalles que falten y enviar).
  const [vista, setVista] = useState(null)
  const [verCarta, setVerCarta] = useState(false)
  const [verLlevar, setVerLlevar] = useState(false)
  const [verDetalle, setVerDetalle] = useState(false)
  const [llevando, setLlevando] = useState({}) // bebidas llevadas que se están guardando
  const [verEntregados, setVerEntregados] = useState(false)
  const [eligiendo, setEligiendo] = useState(null) // { plato, linea? }
  const [borrador, setBorrador] = useBorrador(`borrador_${ref}`)
  // Las bebidas del día se anotan al final, cuando el mesero las ofrece:
  // { 'Jugo del día': 2, 'Guandolo': 1 }. Al enviar se reparten en los platos.
  const [sinCobro, setSinCobro] = useState(false) // caso especial: las adicionales no se cobran
  const [masBebidas, setMasBebidas] = useState({}) // adicionales por agregar a lo ya enviado
  const [preguntando, setPreguntando] = useState(false) // hoja de bebidas antes de enviar
  const [bebidasPedidas, setBebidasPedidas] = useBorrador(`bebidas_${ref}`, {})
  const [corrigiendo, setCorrigiendo] = useState(null) // plato entregado al que le dieron "Deshacer"
  const [enviada, setEnviada] = useState(null) // comanda recién enviada, para mostrarla en grande
  const [enviando, setEnviando] = useState(false)
  const [hojaMesa, setHojaMesa] = useState(false)
  const [llevarModo, setLlevarModo] = useState(false) // lo que se anote va para llevar
  const [reemplazo, setReemplazo] = useState(null) // plato ya pedido que se va a cambiar por otro
  const [otros, setOtros] = useState(null) // otros del personal en esta misma cuenta
  const [deshacer, setDeshacer] = useState(null) // { k: claveLinea, nombre } del último toque rápido
  useEffect(() => {
    if (!deshacer) return
    const t = setTimeout(() => setDeshacer(null), 4000)
    return () => clearTimeout(t)
  }, [deshacer])

  // La cuenta se refresca sola para ver lo que hacen los demás en ella.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') caja.recargar() }, 10000)
    return () => clearInterval(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const cuenta = caja.estado?.cuentas?.find(c => c.client_uuid === ref || String(c.id) === ref)

  // Se abre en lo que toca: vacía, a escoger platos; con algo pedido, al recuento.
  const cargada = !!cuenta && !!caja.menu
  useEffect(() => { if (cargada) setVista(v => v || (cuenta.items.length || borrador.length ? 'pedido' : 'platos')) }, [cargada]) // eslint-disable-line react-hooks/exhaustive-deps

  // Avisa a los demás que esta cuenta la está atendiendo alguien (y si está
  // anotando algo sin enviar), para que no tomen el pedido dos veces.
  const anotando = borrador.reduce((a, l) => a + l.cantidad, 0)
  const refPresencia = cuenta && !cuenta.pendiente ? (cuenta.client_uuid || cuenta.id) : null
  useEffect(() => {
    if (!refPresencia) return
    const avisar = () => document.visibilityState === 'visible' &&
      pedir('POST', `/caja/cuentas/${refPresencia}/presencia`, { anotando }).then(r => setOtros(r.atienden)).catch(() => {})
    avisar()
    const t = setInterval(avisar, 10000)
    return () => clearInterval(t)
  }, [refPresencia, anotando])
  useEffect(() => () => { if (refPresencia) pedir('POST', `/caja/cuentas/${refPresencia}/presencia`, { salir: true }).catch(() => {}) }, [refPresencia])
  const yo = sesion.usuario()?.id
  const conmigo = (otros ?? (cuenta?.atienden || []).filter(p => p.usuario_id !== yo))
  const mesa = caja.mesas?.mesas.find(m => m.id === cuenta?.mesa_id)
  const unidas = (cuenta?.mesas_unidas || []).map(id => caja.mesas?.mesas.find(m => m.id === id)?.nombre).filter(Boolean)
  const esDomicilio = cuenta?.tipo === 'domicilio'
  const titulo = esDomicilio ? `Domicilio ${cuenta.nombre || ''}`.trim()
    : mesa ? `${/^\d+$/.test(mesa.nombre) ? 'Mesa ' : ''}${[mesa.nombre, ...unidas].join(' + ')}` : cuenta?.nombre || 'Cuenta'
  const llamados = (caja.estado?.llamados || []).filter(l => cuenta && (l.mesa_id === cuenta.mesa_id || (cuenta.mesas_unidas || []).includes(l.mesa_id)))
  const categorias = caja.menu?.categorias || []
  const destinoDe = p => categorias.find(c => c.id === p.categoria_id)?.destino || 'cocina'
  // Con cocina se anota primero y se envía junto; sin cocina (la disco) va directo.
  const conCocina = categorias.some(c => c.destino === 'cocina')

  const platos = useMemo(() => {
    const items = caja.menu?.items || []
    const q = buscar.trim().toLowerCase()
    return items.filter(i => (!categoria || i.categoria_id === categoria) && (!q || i.nombre.toLowerCase().includes(q)))
  }, [caja.menu, buscar, categoria])

  // Los más pedidos de esta cuenta y del menú, como accesos rápidos.
  const usados = useMemo(() => {
    const n = {}
    for (const i of cuenta?.items || []) if (i.menu_item_id) n[i.menu_item_id] = (n[i.menu_item_id] || 0) + i.cantidad
    return n
  }, [cuenta])

  // Platos del día (los que traen bebida: menú, bandejas…), con un botón por
  // cada opción de carne para anotarlos de un toque.
  const platosDia = useMemo(() => (caja.menu?.items || [])
    .filter(p => (p.bebidas?.length || p.es_menu_dia) && !(p.fijo_dia && !p.es_menu_dia) && p.disponible && !sinPrecio(p))
    .sort((a, b) => (b.es_menu_dia ? 1 : 0) - (a.es_menu_dia ? 1 : 0))
    .map(p => {
      const grupos = gruposDe(p)
      const g = grupos.find(x => /carne|prote|seco|pesc|pollo/i.test(x.grupo)) || grupos[0]
      const corto = n => n.replace(/^con (carne de |la |el )?/i, '').replace(/^./, c => c.toUpperCase())
      const botones = p.partes_dia ? null : p.platos_dia?.length
        ? p.platos_dia.map(x => ({ k: `d${x.nombre}`, tipo: x.tipo, nombre: x.nombre, detalle: x.incluye, eleccion: { plato_dia: x.nombre, nombre: x.nombre }, es: l => l.plato_dia === x.nombre }))
        : (p.presentaciones?.length || 0) > 1
        ? p.presentaciones.filter(x => x.precio > 0 && !x.agotado).map(x => ({ k: `p${x.id}`, nombre: corto(x.nombre), eleccion: { presentacion_id: x.id, nombre: x.nombre }, es: l => l.presentacion_id === x.id }))
        : g ? g.opciones.filter(o => !o.agotado).map(o => ({ k: `o${o.id}`, nombre: o.nombre, extra: o.precio, eleccion: { opcion_id: o.id, nombre: o.nombre }, es: l => (l.elegidas || []).includes(o.id) }))
        : null
      return { plato: p, botones }
    }), [caja.menu])
  // Platos de la carta que van todos los días junto a los del menú del día.
  const fijosDia = (caja.menu?.items || []).filter(p => p.fijo_dia && !p.es_menu_dia && p.disponible && !sinPrecio(p))

  const conPartes = platosDia.some(x => x.plato.partes_dia)
  const botonesFijos = tipo => fijosDia.filter(p => !(conPartes && p.fijo_dia_tipo === 'sopa')).filter(p => !tipo || (p.fijo_dia_tipo === 'sopa' ? 'sopa' : 'seco') === tipo).map(p => {
    const n = borrador.filter(l => l.menu_item_id === p.id).reduce((a, l) => a + l.cantidad, 0)
    return (
      <BotonPlato key={`f${p.id}`} nombre={p.nombre} n={n} detalle={(p.presentaciones?.length || 0) <= 1 && pesosCorto(p.presentaciones?.[0]?.precio || p.precio)}
        alPoner={() => anotarRapido(p)} alQuitar={() => quitarUno(l => l.menu_item_id === p.id)} />
    )
  })

  const puestoMax = Math.max(0, ...(cuenta?.items || []).map(i => i.puesto || 0), ...borrador.map(l => l.puesto || 0))

  if (caja.estado && !caja.cargando && !cuenta) {
    return (
      <div className="vacio">
        <h2>Esta cuenta ya no está abierta</h2>
        <button className="boton primario" onClick={() => navegar('/caja')}>Volver a la caja</button>
      </div>
    )
  }
  if (!cuenta) return <p className="tenue">Cargando…</p>

  const total = totalDe(cuenta)
  const totalBorrador = borrador.reduce((a, l) => a + l.precio * l.cantidad, 0)
  const refC = refCuenta(cuenta)
  const anticipo = cuenta.anticipo || 0
  const faltaMinimo = Math.max(0, (cuenta.consumo_minimo || 0) - total)
  const platoDe = id => caja.menu?.items.find(p => p.id === id)
  // Al enviar el pedido siempre se pregunta qué bebidas van: esas vienen con los
  // platos. Las que se anoten después son adicionales y se cobran.
  const traeBebida = id => (platoDe(id)?.bebidas?.length || 0) > 0
  const bebidasHoy = conCocina && !esDisco ? caja.menu?.items.find(p => p.bebidas?.length)?.bebidas || [] : []
  const precioExtra = caja.estado?.precio_bebida_extra || 0, precioJarra = caja.estado?.precio_jarra_extra || 0
  const pedidos = cuenta.items.filter(i => i.menu_item_id && i.estado !== 'anulado' && i.estado !== 'por_confirmar')
  const conBebida = pedidos.filter(i => i.opciones?.bebida)
  // Las adicionales van con un plato que siga en la cocina, para que allá las vean.
  const recibeMas = conBebida.findLast(i => i.estado === 'pendiente') || pedidos.findLast(i => i.estado === 'pendiente' && i.destino === 'cocina') || conBebida.at(-1) || pedidos.at(-1)
  const enCocinaBebida = recibeMas?.estado === 'pendiente' && recibeMas.destino === 'cocina'
  const adicionales = pedidos.flatMap(i => adicionalesDe(i).map(a => ({ ...a, item: i })))
  const valeBebida = b => (esJarra(b) ? precioJarra : precioExtra)
  const costoBebidas = m => Object.entries(m).reduce((a, [b, n]) => a + n * valeBebida(b), 0)
  // Recuento para saber qué bebidas ya se llevaron: las que van con los platos
  // se cuentan por nombre; las de la carta (gaseosas) se marcan en su línea.
  const porLlevar = Object.entries(bebidasPorNombre(cuenta.items.filter(i => !['anulado', 'por_confirmar'].includes(i.estado))))
    .map(([nombre, total]) => ({ nombre, total, van: Math.min(total, llevando[nombre] ?? cuenta.bebidas_llevadas?.[nombre] ?? 0) }))
  const seToma = i => i.menu_item_id && ['pendiente', 'listo', 'entregado'].includes(i.estado) && (i.destino === 'barra' || (SE_TOMA.test(i.nombre) && categorias.find(c => c.id === platoDe(i.menu_item_id)?.categoria_id)?.adiciones))
  const cartaLlevar = esDisco || !conCocina ? [] : cuenta.items.filter(seToma)
  const faltanLlevar = porLlevar.reduce((a, b) => a + b.total - b.van, 0) + cartaLlevar.filter(i => i.estado !== 'entregado').reduce((a, i) => a + i.cantidad, 0)
  async function llevar(nombre, n) {
    setLlevando(x => ({ ...x, [nombre]: n }))
    try { await escribir(`/caja/cuentas/${refC}`, { bebidas_llevadas: { [nombre]: n } }, { metodo: 'PATCH', descripcion: `${titulo}: bebidas llevadas` }) } catch (e) { alert(e.message) }
    await caja.recargar()
    setLlevando(x => { if (x[nombre] !== n) return x; const { [nombre]: _, ...resto } = x; return resto })
  }
  // Cobrar o no una adicional que ya está en la cuenta.
  async function cobrarAdicional(a, gratis) {
    try {
      await escribir(`/caja/items/${refItem(a.item)}`, { adicionales: { ...a.item.opciones.adicionales, [a.nombre]: { n: a.n, gratis } } },
        { metodo: 'PATCH', descripcion: `${titulo}: ${a.nombre} ${gratis ? 'sin cobrar' : 'se cobra'}` })
    } catch (e) { alert(e.message) }
    caja.recargar()
  }
  const sumarEn = poner => (b, d) => poner(m => {
    const n = Math.min(40, Math.max(0, (m[b] || 0) + d))
    const { [b]: _, ...resto } = m
    return n ? { ...resto, [b]: n } : resto
  })
  // "2× Jugo del día + Guandolo"
  const etiqueta = lista => {
    const n = {}
    for (const b of lista) n[b] = (n[b] || 0) + 1
    return Object.entries(n).map(([b, c]) => (c > 1 ? `${c}× ${b}` : b)).join(' + ') || null
  }
  // "2× Jugo del día + Guandolo" → ['Jugo del día', 'Jugo del día', 'Guandolo']
  const sueltasDe = i => (i.opciones?.bebida || '').split(' + ').filter(Boolean).flatMap(p => { const m = p.match(/^(\d+)×\s*(.+)$/); return m ? Array(Number(m[1])).fill(m[2]) : [p] })
  const yaVan = b => conBebida.flatMap(sueltasDe).filter(x => x === b).length
  // Quita una bebida ya anotada, primero de las adicionales.
  async function quitarBebida(b) {
    const con = conBebida.filter(i => sueltasDe(i).includes(b))
    const i = con.findLast(x => adicionalesDe(x).some(a => a.nombre === b)) || con.at(-1)
    if (!i || !confirm(`¿Quitar 1 ${b.toLowerCase()} del pedido?`)) return
    const quedan = sueltasDe(i), a = adicionalesDe(i).find(x => x.nombre === b)
    quedan.splice(quedan.indexOf(b), 1)
    const cuerpo = { bebida: etiqueta(quedan), ...(a ? { adicionales: { ...i.opciones.adicionales, [b]: { n: a.n - 1, gratis: Math.min(a.gratis, a.n - 1) } } } : {}) }
    try { await escribir(`/caja/items/${refItem(i)}`, cuerpo, { metodo: 'PATCH', descripcion: `${titulo}: − ${b}` }) } catch (e) { alert(e.message) }
    caja.recargar()
  }
  // Reparte las bebidas del pedido entre sus platos: una a cada uno y las demás por turnos.
  // Si ningún plato trae bebida, quedan como adicionales. → { clave: { bebida, adicionales } }
  const traenBebida = borrador.some(l => traeBebida(l.menu_item_id))
  function repartirBebidas() {
    const a = traenBebida ? borrador.filter(l => traeBebida(l.menu_item_id)) : borrador.slice(0, 1)
    const elegidas = bebidasHoy.flatMap(b => [b, jarraDe(b)]).flatMap(b => Array(bebidasPedidas[b] || 0).fill(b)).sort((x, y) => esJarra(x) - esJarra(y))
    const van = a.map(() => [])
    a.forEach((l, k) => { while (van[k].length < l.cantidad && elegidas.length) van[k].push(elegidas.shift()) })
    for (let k = 0; elegidas.length; k++) van[k % a.length].push(elegidas.shift())
    return Object.fromEntries(a.map((l, k) => [l.clave, van[k].length ? {
      bebida: etiqueta(van[k]),
      ...(traenBebida ? {} : { adicionales: Object.fromEntries(Object.entries(bebidasPedidas).map(([b, n]) => [b, { n, gratis: sinCobro ? n : 0 }])) }),
    } : {}]))
  }
  async function agregarBebidas() {
    const nuevas = Object.entries(masBebidas), tenia = Object.fromEntries(adicionalesDe(recibeMas).map(({ nombre, n, gratis }) => [nombre, { n, gratis }]))
    for (const [b, n] of nuevas) tenia[b] = { n: (tenia[b]?.n || 0) + n, gratis: (tenia[b]?.gratis || 0) + (sinCobro ? n : 0) }
    const bebida = etiqueta([...sueltasDe(recibeMas), ...nuevas.flatMap(([b, n]) => Array(n).fill(b))])
    try {
      await escribir(`/caja/items/${refItem(recibeMas)}`, { bebida, adicionales: tenia }, { metodo: 'PATCH', descripcion: `${titulo}: 🥤 bebidas adicionales` })
      setMasBebidas({}); setSinCobro(false)
    } catch (e) { alert(e.message) }
    caja.recargar()
  }
  const limpiarBorrador = () => { setBorrador([]); setBebidasPedidas({}); setSinCobro(false) }

  async function completarMinimo() {
    if (!confirm(`Se agrega "Consumo mínimo (diferencia)" por ${pesos(faltaMinimo)}. ¿Sigo?`)) return
    try {
      await escribir(`/caja/cuentas/${refC}/items`,
        { ajuste_minimo: true, nombre: 'Consumo mínimo (diferencia)', precio: faltaMinimo, cantidad: 1, client_uuid: uuid() },
        { descripcion: `${titulo}: completar consumo mínimo` })
    } catch (e) { alert(e.message) }
    caja.recargar()
  }

  // Agrega una línea al pedido por enviar (o directo a la cuenta si no hay cocina).
  async function anotar(plato, linea) {
    const l = {
      menu_item_id: plato.id, nombre: plato.nombre, precio: linea?.precio ?? plato.precio, dia: linea?.dia || null, plato_dia: linea?.plato_dia || null, seco: linea?.seco || null,
      presentacion_id: linea?.presentacion_id || null, elegidas: linea?.elegidas || [], sin: linea?.sin || [], extras: linea?.extras || [], adiciones: linea?.adiciones || [], bebida: linea?.bebida || null,
      opciones: linea?.opciones || null, notas: linea?.notas || null, cantidad: linea?.cantidad || 1,
      puesto: linea?.puesto || null, destino: destinoDe(plato), llevar: linea ? !!linea.llevar : llevarModo,
    }
    if (l.llevar && !l.opciones?.llevar) l.opciones = { ...(l.opciones || {}), llevar: true }
    if (!conCocina) {
      const igual = !l.opciones && !l.notas && cuenta.items.find(i => i.menu_item_id === plato.id && !i.notas && !i.opciones)
      try {
        if (igual) {
          await escribir(`/caja/items/${refItem(igual)}`, { cantidad: igual.cantidad + l.cantidad },
            { metodo: 'PATCH', descripcion: `${titulo}: ${plato.nombre} ×${igual.cantidad + l.cantidad}` })
        } else {
          await escribir(`/caja/cuentas/${refC}/items`, { ...l, client_uuid: uuid() }, { descripcion: `${titulo}: ${plato.nombre}` })
        }
      } catch (e) { alert(e.message) }
      caja.recargar()
      return
    }
    setBorrador(bs => {
      const k = claveLinea(l)
      const igual = bs.find(b => claveLinea(b) === k)
      if (igual) return bs.map(b => (b === igual ? { ...b, cantidad: b.cantidad + l.cantidad } : b))
      return [...bs, { ...l, clave: uuid() }]
    })
  }

  // Toque rápido: el plato entra de una (con la carne si se tocó una). Lo
  // que falte escoger o quitar/adicionar se arregla tocando la línea.
  // eleccion = { presentacion_id?, opcion_id?, nombre? } (lo del botón tocado).
  function anotarRapido(p, eleccion = {}) {
    const generales = generalesDe(p, caja.menu)
    const a = armar(p, { dia: eleccion.dia, plato_dia: eleccion.plato_dia, seco: eleccion.seco, presentacion_id: eleccion.presentacion_id, elegidas: eleccion.opcion_id ? [eleccion.opcion_id] : [], llevar: llevarModo }, generales)
    // Con varias presentaciones y sin escoger una, queda pendiente de escoger.
    const sinEscoger = (p.presentaciones?.length || 0) > 1 && !eleccion.presentacion_id
    let opciones = a.opciones
    if (sinEscoger && opciones) { const { presentacion: _, ...resto } = opciones; opciones = Object.keys(resto).length ? resto : null }
    const l = { ...a, opciones, presentacion_id: sinEscoger ? null : a.presentacion_id, bebida: null, notas: null, cantidad: 1 }
    anotar(p, l)
    setDeshacer({ k: claveLinea({ ...l, menu_item_id: p.id, puesto: null, llevar: llevarModo }), nombre: eleccion.dia ? tituloPlato({ nombre: p.nombre, opciones }).nombre : p.nombre + (eleccion.nombre ? ` · ${eleccion.nombre}` : '') })
  }
  function deshacerUltimo() {
    if (!deshacer) return
    if (deshacer.quitada) {
      const l = deshacer.quitada
      setBorrador(bs => {
        const igual = bs.find(b => b.clave === l.clave) || bs.find(b => claveLinea(b) === claveLinea(l))
        return igual ? bs.map(b => (b === igual ? { ...b, cantidad: b.cantidad + 1 } : b)) : [...bs, { ...l, cantidad: 1 }]
      })
      return setDeshacer(null)
    }
    setBorrador(bs => {
      const i = bs.findIndex(b => claveLinea(b) === deshacer.k)
      if (i < 0) return bs
      return bs.map((b, j) => (j === i ? { ...b, cantidad: b.cantidad - 1 } : b)).filter(b => b.cantidad > 0)
    })
    setDeshacer(null)
  }
  // La línea por enviar que cumple f: la que se acaba de tocar o, si no, la
  // última. Para quitar se prefiere una sin arreglos (notas, adiciones…).
  function ultima(f, sinArreglos) {
    const l = borrador.filter(f), simple = x => !x.notas && !x.puesto && !x.sin?.length && !x.extras?.length && !x.adiciones?.length
    const de = (sinArreglos && l.some(simple)) ? l.filter(simple) : l
    return de.find(x => deshacer?.k && claveLinea(x) === deshacer.k) || de[de.length - 1]
  }
  // El − del botón: quita uno de los que aún no se han enviado.
  function quitarUno(f) {
    const l = ultima(f, true)
    if (!l) return
    cambiarLinea(l.clave, { cantidad: l.cantidad - 1 })
    const t = tituloPlato(l), carne = [l.opciones?.presentacion, ...(l.opciones?.elegidas || []).map(x => x.nombre)].filter(x => typeof x === 'string')
    setDeshacer({ quitada: l, k: claveLinea(l), nombre: l.dia ? t.nombre : [l.nombre, ...carne].join(' · ') })
  }
  // Escoge lo que le falta a una línea anotada, de a un plato por toque: con
  // 3 bandejas, tres toques (res, res, cerdo) las dejan definidas.
  function definir(l, cambio) {
    const plato = platoDe(l.menu_item_id)
    const sel = { ...l, ...cambio }
    const a = armar(plato, sel, generalesDe(plato, caja.menu))
    let opciones = a.opciones
    const sinEscoger = (plato.presentaciones?.length || 0) > 1 && !sel.presentacion_id
    if (sinEscoger && opciones) { const { presentacion: _, ...resto } = opciones; opciones = resto }
    const nueva = { ...a, opciones, presentacion_id: sinEscoger ? null : a.presentacion_id, notas: l.notas, puesto: l.puesto, cantidad: 1 }
    cambiarLinea(l.clave, { cantidad: l.cantidad - 1 })
    anotar(plato, nueva)
  }
  // Lo que se puede escoger ahí mismo en la lista: [{ titulo, opciones: [{ nombre, precio, cambio }] }].
  function porDefinir(l) {
    const p = platoDe(l.menu_item_id)
    if (!p || !faltaDe(l).length) return []
    if ((p.presentaciones?.length || 0) > 1 && !l.presentacion_id) return [{ titulo: '¿Cuál?', opciones: p.presentaciones.filter(x => x.precio > 0 && !x.agotado).map(x => ({ nombre: x.nombre, cambio: { presentacion_id: x.id } })) }]
    const lista = []
    if (p.partes_dia && !l.dia?.sopa && !l.dia?.seco) lista.push({ titulo: '¿Qué pidieron?', opciones: [
      ...p.partes_dia.sopas.map(x => ({ nombre: x.nombre, cambio: { dia: { sopa: x.nombre, seco: '' } } })),
      ...p.partes_dia.secos.map(x => ({ nombre: x.nombre, cambio: { dia: { sopa: '', seco: x.nombre } } }))] })
    for (const g of gruposDe(p, l.presentacion_id, l.sin || [])) {
      if (g.opciones.some(o => (l.elegidas || []).includes(o.id))) continue
      lista.push({ titulo: g.grupo, opciones: g.opciones.filter(o => !o.agotado).map(o => ({ nombre: o.nombre, precio: o.precio, cambio: { elegidas: [...(l.elegidas || []), o.id] } })) })
    }
    return lista.slice(0, 1)
  }
  // Lo que aún falta escoger de una línea anotada (la carne…).
  const faltaDe = l => {
    const plato = platoDe(l.menu_item_id)
    if (!plato) return []
    const faltan = armar(plato, l, generalesDe(plato, caja.menu)).faltan
    return (plato.presentaciones?.length || 0) > 1 && !l.presentacion_id ? ['cuál', ...faltan] : faltan
  }

  function tocarPlato(p) {
    if (!p.disponible) return
    if (sinPrecio(p)) return alert(`A ${p.nombre} aún no le han puesto precio. Se pone en Más → Menú y mesas.`)
    if (reemplazo) {
      // Cambiar un plato ya pedido por este.
      const r = reemplazo
      setReemplazo(null)
      setVerCarta(false)
      const base = { cantidad: r.cantidad, puesto: r.puesto || null, llevar: !!r.opciones?.llevar, notas: r.notas || '', bebida: r.opciones?.bebida || null }
      if (tieneOpciones({ ...p, bebidas: [] }, generalesDe(p, caja.menu))) return setEligiendo({ plato: p, enviado: r, linea: base, nuevo: true })
      return guardarEnviado(r, { ...base, menu_item_id: p.id, sin: [], extras: [], adiciones: [] })
    }
    // Con cocina: entra de una y los detalles se arreglan tocando la línea.
    if (conCocina) return anotarRapido(p)
    if (tieneOpciones({ ...p, bebidas: [] }, generalesDe(p, caja.menu))) setEligiendo({ plato: p, linea: llevarModo ? { llevar: true } : undefined, nuevoConModo: true })
    else anotar(p)
  }

  const cambiarLinea = (clave, cambio) => setBorrador(bs => bs.map(b => (b.clave === clave ? { ...b, ...cambio } : b)).filter(b => b.cantidad > 0))

  const sinDefinir = borrador.filter(l => faltaDe(l).length)
  const cuantosSinDefinir = sinDefinir.reduce((a, l) => a + l.cantidad, 0)

  async function enviar(listo = false) {
    if (!borrador.length || enviando) return
    // Sin la carne, el seco… definidos no se manda nada a la cocina.
    if (sinDefinir.length) {
      setVista('pedido')
      setTimeout(() => document.querySelector('.con-falta')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
      return
    }
    if (preguntar && !listo) return setPreguntando(true)
    setPreguntando(false)
    setEnviando(true)
    const conBebidas = preguntar ? repartirBebidas() : {}
    const lineas = borrador.map(l => (conBebidas[l.clave]?.bebida ? { ...l, ...conBebidas[l.clave], opciones: { ...(l.opciones || {}), bebida: conBebidas[l.clave].bebida } } : l))
    const cuerpo = {
      client_uuid: uuid(),
      items: lineas.map(l => ({
        client_uuid: l.clave, menu_item_id: l.menu_item_id, dia: l.dia, plato_dia: l.plato_dia, seco: l.seco, presentacion_id: l.presentacion_id, elegidas: l.elegidas, sin: l.sin, extras: l.extras, adiciones: l.adiciones, bebida: l.bebida, adicionales: l.adicionales, llevar: !!l.llevar,
        cantidad: l.cantidad, notas: l.notas, puesto: l.puesto,
        // Para verlo al instante aunque no haya señal:
        nombre: l.nombre, precio: l.precio, opciones: l.opciones, destino: l.destino, trae_bebida: traeBebida(l.menu_item_id),
      })),
    }
    try {
      const r = await escribir(`/caja/cuentas/${refC}/comanda`, cuerpo, { descripcion: `${titulo}: comanda de ${borrador.length} plato${borrador.length === 1 ? '' : 's'}` })
      setEnviada({ numero: r.pendiente ? null : r.datos?.numero, adicional: r.datos?.adicional, lineas, pendiente: r.pendiente })
      limpiarBorrador()
    } catch (e) { alert(e.message) }
    setEnviando(false)
    caja.recargar()
  }

  async function cambiar(item, cantidad, seguro) {
    // Quitarlo del todo: sale de la cocina, de Pedidos y de la cuenta.
    if (cantidad <= 0 && !seguro && !confirm(`¿Quitar ${item.cantidad > 1 ? `${item.cantidad}× ` : ''}${tituloPlato(item).nombre}?\n\nSale${item.opciones?.bebida ? ' con su bebida' : ''} de la cuenta (−${pesos(item.precio * item.cantidad)})${item.estado !== 'entregado' && item.destino === 'cocina' ? ' y de la cocina. Si ya lo están preparando, avísales.' : '.'}`)) return
    try {
      await escribir(`/caja/items/${refItem(item)}`, { cantidad },
        { metodo: 'PATCH', descripcion: `${titulo}: ${item.nombre} ×${cantidad}` })
    } catch (e) { alert(e.message) }
    caja.recargar()
  }

  // Cambiar un plato que ya se pidió (se acabó algo, cambió de opinión…).
  function editarEnviado(i) {
    const plato = caja.menu?.items.find(p => p.id === i.menu_item_id)
    if (!plato) return
    const generales = generalesDe(plato, caja.menu)
    setEligiendo({ plato, enviado: i, linea: eleccionDe(i, plato, generales) })
  }
  async function guardarEnviado(i, l) {
    const linea = { menu_item_id: l.menu_item_id || i.menu_item_id, dia: l.dia, plato_dia: l.plato_dia, seco: l.seco, presentacion_id: l.presentacion_id, elegidas: l.elegidas, sin: l.sin, extras: l.extras, adiciones: l.adiciones,
      bebida: l.bebida, notas: l.notas, llevar: !!l.llevar, ...('puesto' in l ? { puesto: l.puesto } : {}) }
    try {
      await escribir(`/caja/items/${refItem(i)}`, { linea, cantidad: l.cantidad },
        { metodo: 'PATCH', descripcion: linea.menu_item_id !== i.menu_item_id ? `${titulo}: ${i.nombre} cambiado por otro plato` : `${titulo}: cambio en ${i.nombre}` })
    } catch (e) { alert(e.message) }
    setEligiendo(null)
    caja.recargar()
  }

  async function todoParaLlevar() {
    const v = !cuenta.para_llevar
    try { await escribir(`/caja/cuentas/${refC}`, { para_llevar: v }, { metodo: 'PATCH', descripcion: `${titulo}: ${v ? 'todo para llevar' : 'para comer aquí'}` }) } catch (e) { alert(e.message) }
    caja.recargar()
  }

  async function cambiarHora(h) {
    try { await escribir(`/caja/cuentas/${refC}`, { para_cuando: h }, { metodo: 'PATCH', descripcion: `${titulo}: ${h.toLowerCase()}` }) } catch (e) { alert(e.message) }
    caja.recargar()
  }

  // Marcar un plato desde la mesa: 'entregado', o 'pendiente' para deshacer (no todo sale junto).
  async function marcarPlato(i, estado) {
    if (!i.id) return
    const texto = estado === 'entregado' ? 'entregado' : 'todavía no ha salido'
    try {
      await escribir(`/caja/cuentas/${refC}/estado-items`, { ids: [i.id], estado }, { descripcion: `${titulo}: ${i.nombre} ${texto}` })
    } catch (e) { alert(e.message) }
    caja.recargar()
  }

  async function anular() {
    const conPlatos = cuenta.items.some(i => i.estado !== 'anulado')
    let motivo = ''
    if (conPlatos) {
      motivo = (prompt('¿Por qué se anula esta cuenta? Los platos no se cobran, salen de la cocina y se le avisa al encargado y a Yoni.\n\nEj: el cliente se fue, se abrió en la mesa equivocada…') || '').trim()
      if (!motivo) return
    } else if (!confirm('¿Quitar esta cuenta vacía?')) return
    try {
      await escribir(`/caja/cuentas/${refC}/anular`, { motivo }, { descripcion: `Anular ${titulo}` })
      limpiarBorrador()
      navegar('/caja')
    } catch (e) { alert(e.message) }
  }

  function abrirCobro() {
    if (borrador.length && !confirm(`Hay ${borrador.length} cosa${borrador.length === 1 ? '' : 's'} anotada${borrador.length === 1 ? '' : 's'} sin enviar. No se cobran hasta que las envíes. ¿Cobrar igual?`)) return
    setCobrando(true)
  }

  // El recuento: lo que falta por enviar, lo que está en camino y lo entregado.
  const porPuesto = (a, b) => (a.puesto || 0) - (b.puesto || 0)
  const anotados = [...borrador].sort(porPuesto)
  const entregados = conCocina ? cuenta.items.filter(i => !esBebidaExtra(i) && i.estado === 'entregado').sort(porPuesto) : []
  const enCamino = cuenta.items.filter(i => !esBebidaExtra(i) && !entregados.includes(i)).sort(porPuesto)
  const suma = l => l.reduce((a, i) => a + i.cantidad, 0)
  const enPedido = suma(borrador) + suma(cuenta.items.filter(i => !esBebidaExtra(i)))
  const verPedido = vista === 'pedido'
  const persona = i => (i.puesto ? <small className="de-persona">👤 Persona {i.puesto}</small> : null)

  // Lo enviado a la cocina se cambia solo en los primeros 10 minutos (igual que
  // el servidor); Yoni puede siempre. null = sin límite; 0 = ya no se puede.
  // Pasado ese tiempo el encargado solo puede quitar.
  const puedeQuitar = sesion.usuario()?.rol !== 'mesero'
  const quedaParaCambiar = i => (i.destino !== 'cocina' || !i.enviado_en || sesion.usuario()?.rol === 'admin' ? null
    : Math.max(0, Math.ceil(MINUTOS_CAMBIO - (Date.now() - new Date(i.enviado_en)) / 60000)))

  const filaEnviada = i => {
    const t = tituloPlato(i), queda = quedaParaCambiar(i), cerrado = queda === 0
    return (
      <div key={refItem(i)} className={`item-cuenta ${i.pendiente ? 'pendiente-envio' : ''}`}>
        <div className="crece">
          {i.menu_item_id && i.estado !== 'entregado' && !cerrado && platoDe(i.menu_item_id) ? (
            <button className="texto-boton" onClick={() => editarEnviado(i)} aria-label={`Cambiar ${i.nombre}`}>
              <strong>{i.cantidad > 1 && <b>{i.cantidad}× </b>}{t.nombre} <Pencil size={11} className="tenue" /></strong>
            </button>
          ) : <strong>{i.cantidad > 1 && <b>{i.cantidad}× </b>}{t.nombre}</strong>}
          {persona(i)}
          {i.adicional && <small className="tag-adicional">➕ Adicional</small>}
          {(textoOpciones(t.opciones) || i.notas) && <small className="opciones-item">{[textoOpciones(t.opciones), i.notas].filter(Boolean).join(' · ')}</small>}
          {i.cambiado_en && i.estado !== 'entregado' && <small className="tag-cambio" title={i.cambio || ''}>✏️ Cambió{i.cambio ? ` · ${i.cambio.replace(/^Antes: /, 'antes ')}` : ''}</small>}
          <Estado item={i} domicilio={esDomicilio} alMarcar={estado => marcarPlato(i, estado)}
            alQuitar={cerrado && !puedeQuitar ? null : () => cambiar(i, 0)} alDeshacer={() => setCorrigiendo(i)} />
          {queda > 0 && i.estado !== 'entregado' && <small className="tenue">Se puede cambiar {queda} min más</small>}
          {cerrado && puedeQuitar && i.estado !== 'entregado' && <small className="tenue">Pasaron {MINUTOS_CAMBIO} min: solo se puede quitar</small>}
        </div>
        {cerrado && !puedeQuitar
          ? <button className="cerrado-cambio" aria-label="Ya no se puede cambiar" onClick={() => alert(`Pasaron más de ${MINUTOS_CAMBIO} minutos desde que se envió a la cocina: ya no se puede cambiar. Si hay que quitarlo, pídeselo a un encargado.\n\nSi quieren algo más, agrégalo desde Platos.`)}><Lock size={15} /></button>
          : <div className="contador">
          <button onClick={() => cambiar(i, i.cantidad - 1)} aria-label="Menos"><Minus size={16} /></button>
          <span>{i.cantidad}</span>
          <button onClick={() => cambiar(i, i.cantidad + 1)} disabled={cerrado} aria-label="Más"><Plus size={16} /></button>
        </div>}
        <strong className="item-total">{pesos(i.precio * i.cantidad)}</strong>
      </div>
    )
  }
  const filaAnotada = l => {
    const plato = platoDe(l.menu_item_id), falta = faltaDe(l), t = tituloPlato(l)
    return (
      <div key={l.clave} className={`item-cuenta por-enviar ${falta.length ? 'con-falta' : ''}`}>
        <button className="crece texto-boton" onClick={() => plato && setEligiendo({ plato, linea: l })}>
          <strong>{t.nombre} <Pencil size={11} className="tenue" /></strong>
          {persona(l)}
          {(textoOpciones(t.opciones) || l.notas) && <small className="opciones-item">{[textoOpciones(t.opciones), l.notas].filter(Boolean).join(' · ')}</small>}
        </button>
        <div className="contador">
          <button onClick={() => cambiarLinea(l.clave, { cantidad: l.cantidad - 1 })} aria-label="Menos"><Minus size={16} /></button>
          <span>{l.cantidad}</span>
          <button onClick={() => cambiarLinea(l.clave, { cantidad: l.cantidad + 1 })} aria-label="Más"><Plus size={16} /></button>
        </div>
        <strong className="item-total">{pesos(l.precio * l.cantidad)}</strong>
        {(() => { // Al menú completo se le puede quitar la sopa o el seco, o cambiarle el seco.
          const m = l.dia?.sopa && l.dia?.seco && completoDe(plato?.partes_dia, l.dia)
          return m && (
            <div className="por-definir quitar-parte">
              {l.cantidad > 1 && <small>Toca una vez por cada uno que vaya así</small>}
              <div className="chips">
                <button className="chip" onClick={() => definir(l, { dia: { sopa: '', seco: m.seco } })}>Sin sopa</button>
                <button className="chip" onClick={() => definir(l, { dia: { sopa: m.sopa, seco: '' } })}>Sin seco</button>
                {l.dia.seco !== m.seco && <button className="chip" onClick={() => definir(l, { dia: { sopa: m.sopa, seco: m.seco } })}>Con su seco</button>}
                <select className="chip cambiar-seco" aria-label="Cambiar el seco" value="" onChange={e => definir(l, { dia: { sopa: m.sopa, seco: e.target.value } })}>
                  <option value="">Otro seco…</option>
                  {plato.partes_dia.secos.filter(x => !x.de_menu && x.nombre !== l.dia.seco).map(x => <option key={x.nombre} value={x.nombre}>{x.nombre}</option>)}
                </select>
              </div>
            </div>
          )
        })()}
        {porDefinir(l).map(g => (
          <div key={g.titulo} className="por-definir">
            <small>{g.titulo}{l.cantidad > 1 ? ` · toca una por cada plato (faltan ${l.cantidad})` : ''}</small>
            <div className="chips">
              {g.opciones.map(o => <button key={o.nombre} className="chip" onClick={() => definir(l, o.cambio)}>{o.nombre}{o.precio > 0 && ` +${pesosCorto(o.precio)}`}</button>)}
            </div>
          </div>
        ))}
      </div>
    )
  }

  // La carta completa: aparte, para no llenar la sección de platos.
  const carta = (
    <>
      <div className="buscador">
        <Search size={16} />
        <input placeholder="Buscar plato o bebida" value={buscar} onChange={e => setBuscar(e.target.value)} />
      </div>
      <div className="chips desplazable">
        <button className={`chip ${!categoria ? 'activo' : ''}`} onClick={() => setCategoria(null)}>Todo</button>
        {categorias.map(c => (
          <button key={c.id} className={`chip ${categoria === c.id ? 'activo' : ''}`} onClick={() => setCategoria(c.id)}>{c.nombre}</button>
        ))}
      </div>
      {caja.menu && caja.menu.items.length === 0 && <p className="tenue">El menú está vacío. Se arma en Más → Menú y mesas.</p>}
      <div className="platos">
        {platos.map(p => {
          const n = (usados[p.id] || 0) + borrador.filter(l => l.menu_item_id === p.id).reduce((a, l) => a + l.cantidad, 0)
          const conPrecio = (p.presentaciones || []).filter(x => x.precio > 0 && (!x.agotado || !p.disponible))
          const precios = sinPrecio(p) ? 'Falta precio' : p.presentaciones?.length > 1 ? `desde ${pesosCorto(Math.min(...conPrecio.map(x => x.precio)))}` : pesos(p.precio)
          return (
            <button key={p.id} className={`plato ${p.disponible && !sinPrecio(p) ? "" : "agotado"} dest-${destinoDe(p)}`} onClick={() => tocarPlato(p)}>
              <span>{p.nombre}</span>
              <small>{p.disponible ? precios : 'Agotado'}{p.disponible && !sinPrecio(p) && tieneOpciones({ ...p, bebidas: [] }) ? ' · opciones' : ''}</small>
              {n > 0 && <b className="insignia">{n}</b>}
            </button>
          )
        })}
      </div>
    </>
  )
  // Gaseosas, agua, cerveza… de la carta, a la mano en la sección de bebidas.
  const deLaCarta = esDisco || !conCocina ? [] : (caja.menu?.items || []).filter(p => (destinoDe(p) === 'barra' || (categorias.find(c => c.id === p.categoria_id)?.adiciones && SE_TOMA.test(p.nombre))) && p.disponible && !sinPrecio(p))
  // Se pregunta por las bebidas en todo pedido con comida (no si solo suman una gaseosa).
  const preguntar = conCocina && !esDisco && (bebidasHoy.length > 0 || deLaCarta.length > 0) && borrador.length > 0
    && (!pedidos.length || borrador.some(l => !deLaCarta.some(p => p.id === l.menu_item_id)))
  const nCarta = suma(borrador.filter(l => deLaCarta.some(p => p.id === l.menu_item_id)))
  // Las que tienen sabores o tamaños van con un botón por cada uno.
  const botonesBebida = p => {
    const de = l => l.menu_item_id === p.id, g = gruposDe(p)[0], tamanos = (p.presentaciones || []).filter(x => x.precio > 0 && !x.agotado), varios = (p.presentaciones?.length || 0) > 1
    if (varios) return tamanos.map(x => ({ k: `${p.id}p${x.id}`, p, nombre: `${p.nombre} ${x.nombre}`, detalle: pesos(x.precio), eleccion: { presentacion_id: x.id, nombre: x.nombre }, es: l => de(l) && l.presentacion_id === x.id }))
    if (g) return g.opciones.filter(o => !o.agotado).map(o => ({ k: `${p.id}o${o.id}`, p, nombre: o.nombre, detalle: `${p.nombre} · ${pesos((tamanos[0]?.precio || p.precio) + (o.precio || 0))}`, eleccion: { opcion_id: o.id, nombre: o.nombre }, es: l => de(l) && (l.elegidas || []).includes(o.id) }))
    return [{ k: p.id, p, nombre: p.nombre, detalle: pesos(tamanos[0]?.precio || p.precio), eleccion: {}, es: de }]
  }
  // El jugo del día y el guandolo ya se escogen arriba con los platos: no se repiten aquí.
  const yaArriba = new Set(bebidasHoy.length ? ['jugo del día', ...bebidasHoy.map(b => b.toLowerCase())] : [])
  const otrasBebidas = deLaCarta.filter(p => !yaArriba.has(p.nombre.trim().toLowerCase()))
  const bebidasCarta = otrasBebidas.length > 0 && (
    <details className="bebidas-carta">
      <summary>Gaseosas y otras bebidas{nCarta > 0 && <b> · {nCarta}</b>}</summary>
      <div className="hoy-botones">
        {otrasBebidas.flatMap(botonesBebida).map(x => (
          <BotonPlato key={x.k} nombre={x.nombre} n={suma(borrador.filter(x.es))} detalle={x.detalle}
            alPoner={() => anotarRapido(x.p, x.eleccion)} alQuitar={() => quitarUno(x.es)} />
        ))}
      </div>
    </details>
  )
  const conBotones = conCocina && platosDia.length + fijosDia.length > 0

  return (
    <>
      <Cabecera titulo={titulo} ayuda="cuenta" alVolver={() => navegar('/caja')}>
        {!esDomicilio && (caja.mesas?.mesas || []).length > 0 && <button className="icono" onClick={() => setHojaMesa(true)} aria-label="Cambiar de mesa o juntar"><ArrowLeftRight size={20} /></button>}
        <button className="icono" onClick={anular} aria-label="Anular cuenta"><Trash2 size={20} /></button>
      </Cabecera>

      {esDomicilio && verPedido && <DatosDomicilio negocioId={negocioId} cuenta={cuenta} total={total} alGuardar={caja.recargar} />}
      {conmigo.length > 0 && (
        <p className="aviso otro-mesero">👥 {conmigo.map(p => p.nombre.split(' ')[0]).join(' y ')} también {conmigo.length === 1 ? 'tiene' : 'tienen'} abierta esta cuenta
          {conmigo.some(p => p.anotando) ? ` y está${conmigo.length === 1 ? '' : 'n'} anotando ${conmigo.reduce((a, p) => a + p.anotando, 0)} cosa${conmigo.reduce((a, p) => a + p.anotando, 0) === 1 ? '' : 's'} sin enviar. Pónganse de acuerdo para no pedir doble.` : '.'}</p>
      )}
      {!esDomicilio && verPedido && (cuenta.abierta_por || cuenta.ultimo_por) && (
        <p className="tenue pequeño atiende">Abrió {cuenta.abierta_por?.split(' ')[0] || '—'}{cuenta.ultimo_por && cuenta.ultimo_por !== cuenta.abierta_por ? ` · último pedido: ${cuenta.ultimo_por.split(' ')[0]}` : ''}</p>
      )}
      {!esDomicilio && cuenta.para_llevar && <button className="aviso llevar-cuenta" onClick={todoParaLlevar}>🥡 <b>Todo es para llevar</b> · tocar si lo comen aquí</button>}
      {!esDomicilio && cuenta.para_llevar && <HoraEntrega titulo="¿Para qué hora?" valor={cuenta.para_cuando} alCambiar={cambiarHora} />}
      {esDomicilio && verPedido && cuenta.items.some(i => i.menu_item_id) && !cuenta.enviado_en && (
        <button className="boton grande enviar-domicilio" onClick={async () => {
          try { await escribir(`/caja/cuentas/${refC}/enviado`, {}, { descripcion: `${titulo}: salió` }) } catch (e) { alert(e.message) }
          caja.recargar()
        }}><Bike size={18} /> Salió el domicilio</button>
      )}
      {esDomicilio && cuenta.enviado_en && <p className="positivo centrado pequeño">🛵 Salió a las {new Date(cuenta.enviado_en).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}. Cóbralo cuando paguen.</p>}
      {llamados.map(l => (
        <div key={l.id} className="tarjeta llamado-cuenta">
          {l.motivo === 'cuenta' ? <Receipt size={20} /> : <Bell size={20} />}
          <strong className="crece">{l.motivo === 'cuenta' ? 'Pidieron la cuenta' : 'Están llamando'}</strong>
          <button className="boton chico" onClick={async () => {
            try { await pedir('POST', `/barra/llamados/${l.id}/atender`) } catch (e) { alert(e.message) }
            caja.recargar()
          }}>Ya fui</button>
        </div>
      ))}

      {cuenta.reserva_id && verPedido && (
        <section className="tarjeta reserva-cuenta">
          <div className="fila-titulo">
            <strong><CalendarHeart size={15} /> Reserva</strong>
            <small className="tenue">mínimo {pesosCorto(cuenta.consumo_minimo)}{anticipo > 0 ? ` · anticipo ${pesosCorto(anticipo)}` : ''}</small>
          </div>
          {faltaMinimo > 0
            ? <div className="fila"><span className="crece aviso-texto">Faltan {pesos(faltaMinimo)} para el consumo mínimo</span>
                {!esMesero && <button className="boton chico" onClick={completarMinimo}>Cobrar el mínimo</button>}</div>
            : cuenta.consumo_minimo > 0 && <small className="positivo">Consumo mínimo cumplido ✓</small>}
        </section>
      )}
      {cuenta.por_confirmar > 0 && (
        <Link to="/barra" className="aviso aviso-link"><QrCode size={15} /> Esta mesa pidió {cuenta.por_confirmar} cosa{cuenta.por_confirmar === 1 ? '' : 's'} por QR: confírmalas en Pedidos</Link>
      )}

      <div className="segmentos dos secciones-cuenta" role="tablist">
        <button role="tab" aria-selected={!verPedido} className={`segmento ${verPedido ? '' : 'activo'}`} onClick={() => setVista('platos')}><UtensilsCrossed size={16} /> Platos</button>
        <button role="tab" aria-selected={verPedido} className={`segmento ${verPedido ? 'activo' : ''}`} onClick={() => setVista('pedido')}>
          <ShoppingCart size={16} /> Pedido {enPedido > 0 && <b className={`segmento-n ${borrador.length ? 'nuevos' : ''}`}>{enPedido}</b>}</button>
      </div>

      {vista === 'platos' && (
        <div className="con-envio">
          {conBotones ? (
            <>
              <section className="hoy-rapido">
                {platosDia.map(({ plato: p, botones: opciones }) => {
                  const cuantos = f => borrador.filter(l => l.menu_item_id === p.id && f(l)).reduce((a, l) => a + l.cantidad, 0)
                  // Los menús completos (sopa con su seco) cuentan en su botón, no en los sueltos.
                  const completos = p.partes_dia?.completos || []
                  const es = (l, m) => !!l.dia?.sopa && !!l.dia?.seco && completoDe(p.partes_dia, l.dia) === m
                  const suelto = (l, k, nombre) => l.dia?.[k] === nombre && !completos.some(m => es(l, m))
                  if (p.partes_dia) return (
                    <div key={p.id} className="hoy-plato">
                      <small className="hoy-nombre">{p.nombre} <span className="hoy-acompana">toca lo que pidan</span></small>
                      {p.partes_dia.seco_incluye && <small className="hoy-trae">🍚 El seco trae {p.partes_dia.seco_incluye.toLowerCase()}</small>}
                      {completos.length > 0 && (
                        <div className="hoy-grupo">
                          <small className="hoy-tipo">🍱 Menú completo</small>
                          <div className="hoy-botones anchos">
                            {completos.map(m => (
                              <BotonPlato key={`${m.sopa}+${m.seco}`} nombre={nombreMenu(m)} n={cuantos(l => es(l, m))}
                                detalle={[m.incluye, pesosCorto(precioPartes(p.partes_dia, m.sopa, m.seco) || p.partes_dia.menu || p.precio)].filter(Boolean).join(' · ')}
                                alPoner={() => anotarRapido(p, { dia: { sopa: m.sopa, seco: m.seco } })}
                                alQuitar={() => quitarUno(l => l.menu_item_id === p.id && es(l, m))} />
                            ))}
                          </div>
                        </div>
                      )}
                      {[['sopa', 'sopas', '🍲 Sopas'], ['seco', 'secos', '🍽️ Secos']].map(([k, lista, nombre]) => p.partes_dia[lista].some(x => !x.de_menu) && (
                        <div key={k} className="hoy-grupo">
                          <small className="hoy-tipo">{nombre}</small>
                          <div className="hoy-botones">
                            {p.partes_dia[lista].filter(x => !x.de_menu).map(x => {
                              const precio = (k === 'sopa' ? precioPartes(p.partes_dia, x.nombre, null) : precioPartes(p.partes_dia, null, x.nombre)) || p.precio
                              const n = cuantos(l => suelto(l, k, x.nombre)) + (x.item_id ? suma(borrador.filter(l => l.menu_item_id === x.item_id)) : 0)
                              return (
                                <BotonPlato key={x.nombre} nombre={x.nombre} n={n} detalle={[x.incluye, pesosCorto(precio)].filter(Boolean).join(' · ')}
                                  alPoner={() => anotarRapido(p, { dia: { sopa: '', seco: '', [k]: x.nombre } })}
                                  alQuitar={() => quitarUno(l => (l.menu_item_id === p.id && suelto(l, k, x.nombre)) || (x.item_id && l.menu_item_id === x.item_id))} />
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                  const botones = opciones || [{ k: 'solo', nombre: p.nombre, es: () => true }]
                  return (
                    <div key={p.id} className="hoy-plato">
                      {opciones && <small className="hoy-nombre">{p.nombre}</small>}
                      {p.es_menu_dia && !opciones && <Link to="/menu-ciclo" className="aviso aviso-link">📋 Hoy no han escogido los platos del menú del día. Tocar para escogerlos</Link>}
                      <div className="hoy-botones">
                        {botones.map(b => {
                          const n = cuantos(b.es)
                          return (
                            <BotonPlato key={b.k} nombre={b.nombre} n={n} detalle={[b.detalle, !opciones && pesosCorto(p.precio), b.extra > 0 && `+${pesosCorto(b.extra)}`].filter(Boolean).join(' · ')}
                              alPoner={() => anotarRapido(p, b.eleccion)} alQuitar={() => quitarUno(l => l.menu_item_id === p.id && b.es(l))} />
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
                {botonesFijos().length > 0 && <div className="hoy-plato"><small className="hoy-nombre">Todos los días</small><div className="hoy-botones">{botonesFijos()}</div></div>}
              </section>
              <div className="acciones-platos">
                <button className="boton crece" onClick={() => setVerCarta(true)}><Search size={16} /> Buscar en la carta</button>
                {!esDomicilio && <button className={`boton crece ${llevarModo || cuenta.para_llevar ? 'primario' : ''}`} onClick={() => setVerLlevar(true)}>🥡 Para llevar{llevarModo || cuenta.para_llevar ? ' ✓' : ''}</button>}
              </div>
            </>
          ) : carta}
        </div>
      )}

      {verPedido && (
        <section className="tarjeta pedido-mesa">
          {enPedido === 0 && <p className="tenue centrado">Todavía no hay nada. <button className="texto-boton" onClick={() => setVista('platos')}><b>Escoger platos</b></button></p>}
          {anotados.length > 0 && (
            <div className="grupo-pedido">
              <h3>Por enviar <small className="tenue">{suma(anotados)}</small></h3>
              {anotados.map(filaAnotada)}
            </div>
          )}
          {enCamino.length > 0 && (
            <div className="grupo-pedido">
              {conCocina && <h3><ChefHat size={14} /> En camino <small className="tenue">{suma(enCamino)}</small></h3>}
              {enCamino.map(filaEnviada)}
            </div>
          )}
          {entregados.length > 0 && (
            <div className="grupo-pedido">
              <button className="entregados-boton" aria-expanded={verEntregados} onClick={() => setVerEntregados(v => !v)}>
                <Check size={15} /> <span className="crece">{suma(entregados)} entregado{suma(entregados) === 1 ? '' : 's'}</span>
                <strong>{pesos(entregados.reduce((a, i) => a + i.precio * i.cantidad, 0))}</strong> <ChevronDown size={16} className={verEntregados ? 'girado' : ''} />
              </button>
              {verEntregados && entregados.map(filaEnviada)}
            </div>
          )}
          {adicionales.map(a => (
            <div key={refItem(a.item) + a.nombre} className="item-cuenta jugo-extra">
              <div className="crece">
                <strong><b>{a.n}× </b>{a.nombre}</strong> <small className="tag-adicional">➕ Adicional</small>
                <label className="con-plato"><input type="checkbox" checked={a.gratis >= a.n} onChange={e => cobrarAdicional(a, e.target.checked ? a.n : 0)} /> No cobrar{a.gratis > 0 && a.gratis < a.n ? ` (${a.gratis} ya sin cobrar)` : ''}</label>
              </div>
              <strong className="item-total">{pesos((a.n - a.gratis) * valeBebida(a.nombre))}</strong>
            </div>
          ))}
        </section>
      )}
      {verPedido && porLlevar.length + cartaLlevar.length > 0 && (
        <section className="tarjeta bebidas-llevar">
          <div className="fila-titulo"><strong>🥤 Bebidas a la mesa</strong>
            <small className={faltanLlevar ? 'aviso-texto' : 'positivo'}>{faltanLlevar ? `falta${faltanLlevar === 1 ? '' : 'n'} ${faltanLlevar} por llevar` : 'todas llevadas ✓'}</small></div>
          {porLlevar.map(b => (
            <div key={b.nombre} className={`llevar-fila ${b.van >= b.total ? 'llevada' : ''}`}>
              <div className="crece"><b>{b.total}× {b.nombre}</b>{b.total > 1 && b.van > 0 && b.van < b.total && <small>faltan {b.total - b.van}</small>}</div>
              {b.total > 1 && b.van < b.total && (
                <div className="contador">
                  <button onClick={() => llevar(b.nombre, b.van - 1)} disabled={!b.van} aria-label={`Una menos llevada de ${b.nombre}`}><Minus size={16} /></button>
                  <span>{b.van}</span>
                  <button onClick={() => llevar(b.nombre, b.van + 1)} aria-label={`Una más llevada de ${b.nombre}`}><Plus size={16} /></button>
                </div>
              )}
              {b.van >= b.total
                ? <button className="llevar-hecho" onClick={() => llevar(b.nombre, 0)} aria-label={`Deshacer ${b.nombre}`}><Check size={15} /> Llevada{b.total > 1 ? 's' : ''} · <u>deshacer</u></button>
                : <button className="boton chico exito" onClick={() => llevar(b.nombre, b.total)} aria-label={`Llevar ${b.nombre}`}><Check size={14} /> {b.total > 1 ? 'Todas' : 'Llevada'}</button>}
            </div>
          ))}
          {cartaLlevar.map(i => (
            <div key={refItem(i)} className={`llevar-fila ${i.estado === 'entregado' ? 'llevada' : ''}`}>
              <div className="crece"><b>{i.cantidad}× {tituloPlato(i).nombre}</b>{textoOpciones(tituloPlato(i).opciones) && <small>{textoOpciones(tituloPlato(i).opciones)}</small>}</div>
              {i.estado === 'entregado'
                ? <button className="llevar-hecho" onClick={() => marcarPlato(i, 'pendiente')} aria-label={`Deshacer ${i.nombre}`}><Check size={15} /> Llevada{i.cantidad > 1 ? 's' : ''} · <u>deshacer</u></button>
                : <button className="boton chico exito" disabled={i.pendiente} onClick={() => marcarPlato(i, 'entregado')} aria-label={`Llevar ${i.nombre}`}><Check size={14} /> {i.cantidad > 1 ? 'Todas' : 'Llevada'}</button>}
            </div>
          ))}
        </section>
      )}
      {verPedido && !preguntar && recibeMas && bebidasHoy.length > 0 && (
        <section id="bebidas-pedido" className="tarjeta bebidas-pedido">
          <strong>🥤 Bebidas adicionales</strong>
          <small className="tenue">Las que pidan después del pedido se cobran{precioExtra > 0 && `: ${pesos(precioExtra)} cada una`}{precioJarra > 0 && ` · jarra ${pesos(precioJarra)}`}. {enCocinaBebida ? 'La cocina las ve.' : 'La cocina ya no las ve: sírvelas tú.'}</small>
          <ElegirBebidas bebidas={bebidasHoy} valores={masBebidas} sumar={sumarEn(setMasBebidas)}
            yaVan={b => [b, jarraDe(b)].filter(yaVan).map(x => <button key={x} className="ya-van" onClick={() => quitarBebida(x)}>{x === b ? `ya van ${yaVan(x)}` : `ya va ${yaVan(x) > 1 ? `${yaVan(x)} jarras` : 'la jarra'}`} · <u>quitar{yaVan(x) > 1 ? ' 1' : ''}</u></button>)} />
          {Object.keys(masBebidas).length > 0 && <>
            <label className="con-plato"><input type="checkbox" checked={sinCobro} onChange={e => setSinCobro(e.target.checked)} /> Caso especial: no cobrar</label>
            <button className="boton primario" onClick={agregarBebidas}><Check size={18} /> Agregar{sinCobro ? ' sin cobrar' : ` · +${pesos(costoBebidas(masBebidas))}`}</button>
          </>}
          {bebidasCarta}
        </section>
      )}
      {verPedido && !preguntar && !(recibeMas && bebidasHoy.length) && bebidasCarta && <section className="tarjeta bebidas-pedido"><strong>🥤 Bebidas</strong>{bebidasCarta}</section>}
      {preguntando && preguntar && (
        <Hoja titulo="🥤 ¿Qué bebidas van a querer?" alCerrar={() => setPreguntando(false)}>
          <div className="bebidas-pedido en-hoja">
            {bebidasHoy.length > 0 && <>
              <small className="tenue">{traenBebida ? 'Van con los platos. Una jarra alcanza para 6 vasos. Las que pidan después se cobran como adicionales.' : 'Estos platos no traen bebida: se cobran como adicionales.'}</small>
              <ElegirBebidas bebidas={bebidasHoy} valores={bebidasPedidas} sumar={sumarEn(setBebidasPedidas)} />
              {!traenBebida && Object.keys(bebidasPedidas).length > 0 && (
                <label className="con-plato"><input type="checkbox" checked={sinCobro} onChange={e => setSinCobro(e.target.checked)} /> Caso especial: no cobrar</label>
              )}
            </>}
            {bebidasCarta}
            {Object.keys(bebidasPedidas).length + nCarta > 0
              ? <button className="boton primario grande" disabled={enviando} onClick={() => enviar(true)}><Send size={18} /> Enviar a cocina · {pesosCorto(totalBorrador + (traenBebida || sinCobro ? 0 : costoBebidas(bebidasPedidas)))}</button>
              : <button className="boton grande" disabled={enviando} onClick={() => enviar(true)}>No quieren bebida · enviar así</button>}
          </div>
        </Hoja>
      )}

      {deshacer && !verPedido && !eligiendo && (
        <div className="toast-deshacer">
          <span className="crece">{deshacer.quitada ? '−1' : '+1'} {deshacer.nombre}</span>
          <button onClick={deshacerUltimo}>Deshacer</button>
        </div>
      )}

      {borrador.length > 0 && !verPedido ? (
        <div className="barra-cobro envio">
          <button className="boton primario crece ver-pedido" onClick={() => { setVista('pedido'); window.scrollTo(0, 0) }}>
            <ShoppingCart size={18} /> Ver pedido ({suma(borrador)}) · {pesosCorto(totalBorrador)}
          </button>
        </div>
      ) : borrador.length > 0 ? (
        <div className="barra-cobro envio">
          <button className="boton secundario" onClick={() => confirm('¿Borrar lo anotado sin enviar?') && limpiarBorrador()} aria-label="Borrar lo anotado"><X size={18} /></button>
          <button className={`boton crece enviar-cocina ${cuantosSinDefinir ? 'falta-definir' : 'primario'}`} disabled={enviando} onClick={() => enviar()}>
            {cuantosSinDefinir ? `Falta definir ${cuantosSinDefinir} plato${cuantosSinDefinir === 1 ? '' : 's'}` : <><Send size={18} /> {!esDisco || borrador.some(l => l.destino === 'cocina') ? 'Enviar a cocina' : 'Enviar a barra'} ({suma(borrador)}) · {pesosCorto(totalBorrador)}</>}
          </button>
        </div>
      ) : (
        <div className="barra-cobro">
          <button className="ver-detalle" disabled={!total} onClick={() => setVerDetalle(true)} aria-label="Ver de dónde sale el total"><small>{anticipo > 0 ? `Total · menos anticipo ${pesosCorto(anticipo)}` : 'Total'}{total > 0 && ' · ver detalle'}</small><strong>{pesos(Math.max(0, total - anticipo))}</strong></button>
          {esMesero
            ? <small className="tenue cobra-encargado">Para cobrar,<br />avísale al encargado</small>
            : <button className="boton exito" disabled={!total} onClick={abrirCobro}><Wallet size={18} /> Cobrar</button>}
        </div>
      )}

      {(verCarta || reemplazo) && (
        <Hoja titulo={reemplazo ? `Cambiar ${tituloPlato(reemplazo).nombre} por…` : 'La carta'} alCerrar={() => { setVerCarta(false); setReemplazo(null); setBuscar('') }}>
          <div className="carta-hoja">{carta}</div>
        </Hoja>
      )}
      {verDetalle && <Hoja titulo={`Detalle · ${titulo}`} alCerrar={() => setVerDetalle(false)}><DetalleCuenta items={cuenta.items} anticipo={anticipo} /></Hoja>}
      {verLlevar && (
        <Hoja titulo="Para llevar" alCerrar={() => setVerLlevar(false)}>
          <button className={`boton grande ${llevarModo ? 'primario' : ''}`} onClick={() => { setLlevarModo(v => !v); setVerLlevar(false) }}>{llevarModo ? '✓ Lo que anote ya va para llevar · quitar' : 'Solo lo que anote desde ahora'}</button>
          <button className={`boton grande ${cuenta.para_llevar ? 'primario' : ''}`} onClick={() => { todoParaLlevar(); setVerLlevar(false) }}>{cuenta.para_llevar ? '✓ Todo es para llevar · quitar' : 'Todo el pedido'}</button>
          <p className="tenue pequeño">Para un solo plato, tócalo en Pedido y márcalo ahí.</p>
        </Hoja>
      )}
      {eligiendo && (
        <ElegirPlato plato={eligiendo.plato}
          inicial={eligiendo.linea && eligiendo.linea.clave && !eligiendo.enviado && eligiendo.linea.cantidad > 1 ? { ...eligiendo.linea, cantidad: 1 } : eligiendo.linea} generales={generalesDe(eligiendo.plato, caja.menu)}
          repartir={!eligiendo.enviado && !(eligiendo.linea && !eligiendo.nuevoConModo)}
          conBebida={!!eligiendo.enviado && !eligiendo.nuevo}
          textoBoton={eligiendo.enviado ? (eligiendo.nuevo ? 'Cambiar' : 'Guardar cambio') : eligiendo.linea && !eligiendo.nuevoConModo ? 'Guardar' : 'Agregar'}
          puestos={!esDomicilio && conCocina ? Math.max(puestoMax, 4) : 0}
          aviso={eligiendo.linea?.clave && !eligiendo.enviado && eligiendo.linea.cantidad > 1
            ? `Son ${eligiendo.linea.cantidad} iguales: el cambio es para 1. Sube la cantidad si es para más.`
            : eligiendo.enviado && eligiendo.enviado.estado !== 'entregado' && eligiendo.enviado.destino === 'cocina'
            ? (eligiendo.nuevo ? `Cambia ${eligiendo.enviado.nombre} por ${eligiendo.plato.nombre}. ` : '') + 'Ya está en la cocina: le saldrá marcado CAMBIÓ.' : null}
          alCambiarPlato={eligiendo.enviado && !eligiendo.nuevo ? () => { setReemplazo(eligiendo.enviado); setEligiendo(null) } : null}
          alQuitar={eligiendo.nuevo || eligiendo.nuevoConModo ? null : eligiendo.enviado ? () => { setEligiendo(null); cambiar(eligiendo.enviado, 0) }
            : eligiendo.linea ? () => { cambiarLinea(eligiendo.linea.clave, { cantidad: 0 }); setEligiendo(null) } : null}
          alCerrar={() => setEligiendo(null)}
          alAgregar={l => {
            if (eligiendo.enviado) return guardarEnviado(eligiendo.enviado, l)
            if (eligiendo.linea && !eligiendo.nuevoConModo) {
              const orig = borrador.find(b => b.clave === eligiendo.linea.clave)
              if (orig && orig.cantidad > l.cantidad) {
                // Eran varios iguales y cambia solo uno (o algunos): se separan.
                setBorrador(bs => bs.map(b => (b.clave === orig.clave ? { ...b, cantidad: b.cantidad - l.cantidad } : b)))
                anotar(eligiendo.plato, { ...l, puesto: 'puesto' in l ? l.puesto : orig.puesto })
              } else {
                setBorrador(bs => bs.map(b => (b.clave === eligiendo.linea.clave ? { ...b, ...l, clave: b.clave, puesto: 'puesto' in l ? l.puesto : b.puesto } : b)))
              }
            } else anotar(eligiendo.plato, l)
            setEligiendo(null)
          }} />
      )}

      {hojaMesa && <CambiarMesa cuenta={cuenta} caja={caja} refC={refC} titulo={titulo} alCerrar={() => setHojaMesa(false)} />}

      {enviada && <ComandaEnviada comanda={enviada} titulo={titulo} alCerrar={() => setEnviada(null)} />}

      {corrigiendo && (() => {
        const i = corrigiendo, cerrar = () => setCorrigiendo(null), cerrado = quedaParaCambiar(i) === 0 && !puedeQuitar
        return (
          <Hoja titulo={`${i.cantidad > 1 ? `${i.cantidad}× ` : ''}${tituloPlato(i).nombre}`} alCerrar={cerrar}>
            {cerrado
              ? <p className="aviso">Pasaron más de {MINUTOS_CAMBIO} minutos desde que se envió a la cocina: para quitarlo de la cuenta, pídeselo a un encargado.</p>
              : <button className="boton peligro grande" onClick={() => { cerrar(); cambiar(i, 0, true) }}><Trash2 size={18} /> Quitar de la cuenta · −{pesos(i.precio * i.cantidad)}</button>}
            <button className="boton grande" onClick={() => { cerrar(); marcarPlato(i, 'pendiente') }}>Todavía no ha salido: devolver a {i.destino === 'barra' ? 'la barra' : 'la cocina'}</button>
            {!cerrado && <p className="tenue pequeño">Si lo devuelves, se sigue cobrando.</p>}
          </Hoja>
        )
      })()}
      {cobrando && (
        <Cobrar negocioId={negocioId} cuenta={cuenta} titulo={titulo} total={total} anticipo={anticipo}
          alCerrar={() => setCobrando(false)}
          alCobrar={() => { setCobrando(false); limpiarBorrador(); caja.recargar(); navegar('/caja') }} />
      )}
    </>
  )
}

function Estado({ item, domicilio, alMarcar, alQuitar, alDeshacer }) {
  if (!item.menu_item_id) return null
  if (item.pendiente) return <span className="estado-pill enviando"><Clock size={11} /> Sin señal, se envía solo</span>
  // Un solo toque: lo que sale de la cocina se lleva de una a la mesa (en un
  // domicilio solo queda listo; "Salió el domicilio" es aparte).
  const hecho = domicilio ? 'Listo' : 'Entregado'
  if (item.estado === 'pendiente' || item.estado === 'listo') {
    const donde = item.destino === 'barra' ? 'En barra' : 'En cocina'
    const m = item.creado_en ? minDesde(item.creado_en) : null
    return (
      <span className="estado-fila">
        <span className={`estado-pill preparando ${m >= 20 ? 'tarde' : ''}`}>{donde}{m !== null ? ` · ${m} min` : ''}{item.comanda ? ` · #${item.comanda}` : ''}</span>
        <button className="boton chico exito" onClick={() => alMarcar('entregado')}><Check size={13} /> {hecho}</button>
        {alQuitar && <button className="texto-boton deshacer" onClick={alQuitar}>Quitar</button>}
      </span>
    )
  }
  if (item.estado === 'entregado') return (
    <span className="estado-fila">
      <span className="estado-pill entregado"><Check size={11} /> {hecho}</span>
      <button className="texto-boton deshacer" onClick={alDeshacer}>Deshacer</button>
    </span>
  )
  return null
}

// Mientras no haya pantalla en la cocina: la comanda en letra grande para
// mostrarla o mandarla por WhatsApp.
function ComandaEnviada({ comanda, titulo, alCerrar }) {
  const [grande, setGrande] = useState(false)
  const cocina = comanda.lineas.filter(l => l.destino === 'cocina')
  const otras = comanda.lineas.filter(l => l.destino !== 'cocina')
  const linea = l => `${l.cantidad}× ${tituloPlato(l).nombre}${l.puesto ? ` (persona ${l.puesto})` : ''}${textoOpciones(tituloPlato(l).opciones) ? ` — ${textoOpciones(tituloPlato(l).opciones)}` : ''}${l.notas ? ` — ${l.notas}` : ''}`
  const texto = [`*${titulo.toUpperCase()}*${comanda.numero ? ` · Comanda #${comanda.numero}` : ''}`, ...cocina.map(linea),
    ...(otras.length ? ['', '_Bebidas / barra:_', ...otras.map(linea)] : [])].join('\n')

  useEffect(() => {
    if (grande) return
    const t = setTimeout(alCerrar, 6000)
    return () => clearTimeout(t)
  }, [grande, alCerrar])

  if (!grande) {
    return (
      <div className="toast toast-comanda">
        <span className="crece">✓ {comanda.pendiente ? 'Guardada, se envía al volver la señal' : comanda.adicional ? `Adicional enviado al pedido #${comanda.numero}` : `Comanda${comanda.numero ? ` #${comanda.numero}` : ''} enviada`}</span>
        <button className="boton chico" onClick={() => setGrande(true)}><Maximize2 size={14} /> Ver en grande</button>
      </div>
    )
  }
  return (
    <div className="comanda-grande" onClick={alCerrar}>
      <div onClick={e => e.stopPropagation()}>
        <div className="fila-titulo">
          <h2>{titulo}{comanda.numero ? ` · #${comanda.numero}` : ''}</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={24} /></button>
        </div>
        {cocina.map(l => (
          <div key={l.clave} className="cg-linea">
            <b>{l.cantidad}×</b>
            <div>
              {l.nombre}{l.puesto ? <small> · P{l.puesto}</small> : null}
              {(l.opciones || l.notas) && <em>{[textoOpciones(l.opciones), l.notas].filter(Boolean).join(' · ')}</em>}
            </div>
          </div>
        ))}
        {otras.length > 0 && <p className="tenue">Barra: {otras.map(l => `${l.cantidad}× ${l.nombre}`).join(', ')}</p>}
        <a className="boton primario grande" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
      </div>
    </div>
  )
}

// Grupo grande: se juntan mesas a esta cuenta, o se pasa la cuenta a otra mesa.
function CambiarMesa({ cuenta, caja, refC, titulo, alCerrar }) {
  const [modo, setModo] = useState(cuenta.mesa_id ? null : 'cambiar') // 'cambiar' | 'juntar'
  const [unidas, setUnidas] = useState(cuenta.mesas_unidas || [])
  const [guardando, setGuardando] = useState(false)
  const todas = caja.mesas?.mesas || []
  const mesas = todas.filter(m => m.id !== cuenta.mesa_id)
  const nombre = id => todas.find(m => m.id === id)?.nombre
  // Una mesa con cuenta pero sin nada pedido se puede usar: esa cuenta vacía se borra sola.
  const ocupada = m => (caja.estado?.cuentas || []).some(c => c !== cuenta && (c.items.length > 0 || c.por_confirmar > 0 || c.reserva_id) && [c.mesa_id, ...(c.mesas_unidas || [])].includes(m.id))
  const alterna = id => setUnidas(u => (u.includes(id) ? u.filter(x => x !== id) : [...u, id]))
  async function guardar(cuerpo, texto) {
    setGuardando(true)
    try { await escribir(`/caja/cuentas/${refC}`, cuerpo, { metodo: 'PATCH', descripcion: texto }); caja.recargar(); alCerrar() }
    catch (e) { alert(e.message); setGuardando(false); caja.recargar() }
  }
  const platos = cuenta.items.filter(i => i.menu_item_id)
  function pasar(m) {
    const n = platos.reduce((a, i) => a + i.cantidad, 0)
    const antes = [cuenta.mesa_id, ...(cuenta.mesas_unidas || [])].filter(x => x && x !== m.id).map(nombre).filter(Boolean)
    const queda = !antes.length ? '' : `\n\n${antes.join(' y ')} ${antes.length > 1 ? 'quedan' : 'queda'} ${platos.some(i => i.estado === 'entregado') ? 'por limpiar' : antes.length > 1 ? 'libres' : 'libre'}.`
    if (confirm(`¿Pasar ${titulo} a ${m.nombre}?\n\nSe va todo${n ? `: ${n} cosa${n === 1 ? '' : 's'} pedida${n === 1 ? '' : 's'}, ${pesos(totalDe(cuenta))}` : ''}.${queda}`)) guardar({ mesa_id: m.id, mesas_unidas: [] }, `${titulo} pasa a ${m.nombre}`)
  }
  const chip = (m, activo, tocar) => (
    <button key={m.id} className={`chip mesa-destino ${activo ? 'activo' : ''}`} disabled={guardando || ocupada(m)} onClick={tocar}>{activo && '✓ '}{m.nombre}{ocupada(m) && <small>ocupada</small>}</button>
  )
  const juntas = [cuenta.mesa_id, ...unidas].map(nombre).filter(Boolean)
  return (
    <Hoja titulo={modo === 'cambiar' ? '¿A qué mesa se pasaron?' : modo === 'juntar' ? '¿Qué mesas se juntan?' : titulo} alCerrar={alCerrar}>
      {!modo && <>
        <button className="opcion-mesa" onClick={() => setModo('cambiar')}><ArrowLeftRight size={22} /><span><b>Se cambiaron de mesa</b><small>Se va todo lo pedido y esta mesa se desocupa</small></span></button>
        <button className="opcion-mesa" onClick={() => setModo('juntar')}><Plus size={22} /><span><b>{cuenta.mesas_unidas?.length ? 'Juntar o separar mesas' : 'Juntar otra mesa'}</b><small>Grupo grande: siguen aquí y usan más mesas, con una sola cuenta</small></span></button>
      </>}
      {modo === 'cambiar' && <>
        <p className="tenue pequeño">Se va todo lo pedido con su cuenta. La cocina ve la mesa nueva.</p>
        <div className="chips">{mesas.map(m => chip(m, false, () => pasar(m)))}</div>
      </>}
      {modo === 'juntar' && <>
        <p className="tenue pequeño">Toca las mesas que se suman a {nombre(cuenta.mesa_id)}. Tócalas otra vez para separarlas.</p>
        <div className="chips">{mesas.map(m => chip(m, unidas.includes(m.id), () => alterna(m.id)))}</div>
        <button className="boton primario grande" disabled={guardando} onClick={() => guardar({ mesas_unidas: unidas }, `Mesas juntas: ${juntas.join(' + ')}`)}>{juntas.length > 1 ? `Juntar ${juntas.join(' + ')}` : `Dejar solo ${juntas[0]}`}</button>
      </>}
    </Hoja>
  )
}

// Una fila por bebida: jarra y vasos.
function ElegirBebidas({ bebidas, valores, sumar, yaVan }) {
  return bebidas.map(b => (
    <div key={b} className="bebida-fila">
      <span className="crece">{b}{yaVan?.(b)}</span>
      <label className={`jarra ${valores[jarraDe(b)] ? 'activo' : ''}`}>
        <input type="checkbox" checked={!!valores[jarraDe(b)]} onChange={e => sumar(jarraDe(b), e.target.checked ? 1 : -1)} aria-label={jarraDe(b)} /> Jarra
      </label>
      <div className="contador grande">
        <button onClick={() => sumar(b, -1)} disabled={!valores[b]} aria-label={`Una ${b} menos`}><Minus size={18} /></button>
        <span>{valores[b] || 0}</span>
        <button onClick={() => sumar(b, 1)} aria-label={`Una ${b} más`}><Plus size={18} /></button>
      </div>
    </div>
  ))
}
