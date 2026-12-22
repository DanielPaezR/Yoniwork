import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Cabecera from '../componentes/Cabecera'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { Minus, Plus, Search, Clock, Trash2, Wallet, CalendarHeart, QrCode, ChefHat, Send, Check, Maximize2, X, Pencil, Combine, Bike, Bell, Receipt } from 'lucide-react'
import { escribir, uuid, pedir, sesion } from '../servicios/api'
import { useCaja, refCuenta, refItem, totalDe } from '../servicios/caja'
import { tieneOpciones, textoOpciones, claveLinea, generalesDe, sinPrecio, eleccionDe, armar, gruposDe, TIPOS_DIA } from '../servicios/platos'
import { pesos, pesosCorto } from '../utils/formato'
import Cobrar from '../componentes/Cobrar'
import ElegirPlato from '../componentes/ElegirPlato'
import PlatosDeHoy from '../componentes/PlatosDeHoy'
import { DatosDomicilio } from '../componentes/Domicilios'
import { Hoja } from '../componentes/InventarioHojas'

const minDesde = f => Math.max(0, Math.floor((Date.now() - new Date(f)) / 60000))

// Lo que el mesero va anotando antes de mandarlo a cocina queda guardado en
// el teléfono: si se cierra la app o se va la señal, no se pierde.
function useBorrador(clave, vacio = []) {
  const k = clave
  const [lineas, setLineas] = useState(() => { try { return JSON.parse(localStorage.getItem(k)) || vacio } catch { return vacio } })
  useEffect(() => { try { Object.keys(lineas).length ? localStorage.setItem(k, JSON.stringify(lineas)) : localStorage.removeItem(k) } catch {} }, [k, lineas])
  return [lineas, setLineas]
}

export default function Cuenta() {
  const { ref } = useParams()
  const [params] = useSearchParams()
  const negocioId = Number(params.get('negocio'))
  const caja = useCaja(negocioId)
  const navegar = useNavigate()
  const [buscar, setBuscar] = useState('')
  const [categoria, setCategoria] = useState(null)
  const esMesero = sesion.usuario()?.rol === 'mesero' // toma pedidos pero no cobra
  // La lista de lo pedido está arriba de los botones: al anotar crece, y la
  // página se corre lo mismo para que el botón siga debajo del dedo.
  const listaPedido = useRef(null)
  const quieto = useRef(null)
  useLayoutEffect(() => {
    if (quieto.current === null || !listaPedido.current) return
    const crecio = listaPedido.current.offsetHeight - quieto.current
    quieto.current = null
    if (crecio) window.scrollBy({ top: crecio, behavior: 'instant' })
  })
  const [cobrando, setCobrando] = useState(params.get('cobrar') === '1' && !esMesero)
  const [puesto, setPuesto] = useState(null)
  const [puestos, setPuestos] = useState(2)
  const [eligiendo, setEligiendo] = useState(null) // { plato, linea? }
  const [borrador, setBorrador] = useBorrador(`borrador_${ref}`)
  // Las bebidas del día se anotan al final, cuando el mesero las ofrece:
  // { 'Jugo del día': 2, 'Guandolo': 1 }. Al enviar se reparten en los platos.
  const [bebidasPedidas, setBebidasPedidas] = useBorrador(`bebidas_${ref}`, {})
  const [enviada, setEnviada] = useState(null) // comanda recién enviada, para mostrarla en grande
  const [enviando, setEnviando] = useState(false)
  const [hojaMesa, setHojaMesa] = useState(false)
  const [hojaPlatos, setHojaPlatos] = useState(false) // escoger los platos del día de hoy
  const [secoDe, setSecoDe] = useState(null) // plato del día al que le están escogiendo el seco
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
  // Menú del día: la sopa y el seco se escogen aparte. Al tocar una sopa se
  // abre con qué seco va; al tocar un seco, con qué sopa (o solo).
  const botonesPartes = p => {
    const { sopas, secos } = p.partes_dia
    const par = (sopa, seco) => ({ eleccion: { dia: { sopa, seco }, nombre: [sopa || (sopa === '' && 'solo el seco'), seco || (seco === '' && 'sola')].filter(Boolean).join(' + ') }, es: l => l.dia?.sopa === sopa && l.dia?.seco === seco })
    const de = (x, tipo) => ({
      k: `${tipo}${x.nombre}`, tipo, nombre: x.nombre, detalle: x.incluye || (x.precio ? pesosCorto(x.precio) : ''), fija: x.item_id,
      es: l => l.dia?.[tipo] === x.nombre || (x.item_id && l.menu_item_id === x.item_id),
    })
    return [
      ...sopas.map(x => ({ ...de(x, 'sopa'), ...(secos.length ? { titulo: 'con qué seco', con: [
        ...(x.item_id ? [{ nombre: 'Así como viene', fija: x.item_id, es: l => l.menu_item_id === x.item_id }] : []),
        ...[...secos].sort((a, b) => x.secos.includes(b.nombre) - x.secos.includes(a.nombre)).map(s => ({ nombre: s.nombre, ...par(x.nombre, s.nombre) })),
        ...(x.item_id ? [] : [{ nombre: 'Solo la sopa', detalle: p.partes_dia.solo_sopa ? pesosCorto(p.partes_dia.solo_sopa) : '', ...par(x.nombre, '') }]),
        { nombre: 'Aún no sabe', luego: true, ...par(x.nombre, null) },
      ] } : { eleccion: par(x.nombre, null).eleccion }) })),
      ...secos.map(x => ({ ...de(x, 'seco'), ...(sopas.length ? { titulo: 'con qué sopa', con: [
        ...sopas.map(s => ({ nombre: s.nombre, detalle: s.precio ? pesosCorto(s.precio) : '', ...par(s.nombre, x.nombre) })),
        { nombre: 'Solo el seco', ...par('', x.nombre) },
        { nombre: 'Aún no sabe', luego: true, ...par(null, x.nombre) },
      ] } : { eleccion: par(null, x.nombre).eleccion }) })),
    ]
  }
  const platosDia = useMemo(() => (caja.menu?.items || [])
    .filter(p => (p.bebidas?.length || p.es_menu_dia) && !(p.fijo_dia && !p.es_menu_dia) && p.disponible && !sinPrecio(p))
    .sort((a, b) => (b.es_menu_dia ? 1 : 0) - (a.es_menu_dia ? 1 : 0))
    .map(p => {
      const grupos = gruposDe(p)
      const g = grupos.find(x => /carne|prote|seco|pesc|pollo/i.test(x.grupo)) || grupos[0]
      const corto = n => n.replace(/^con (carne de |la |el )?/i, '').replace(/^./, c => c.toUpperCase())
      const botones = p.partes_dia ? botonesPartes(p) : p.platos_dia?.length
        ? p.platos_dia.map(x => ({ k: `d${x.nombre}`, tipo: x.tipo, nombre: x.nombre, detalle: x.incluye, secos: x.secos?.length > 1 ? x.secos : null, eleccion: { plato_dia: x.nombre, nombre: x.nombre }, es: l => l.plato_dia === x.nombre }))
        : (p.presentaciones?.length || 0) > 1
        ? p.presentaciones.filter(x => x.precio > 0).map(x => ({ k: `p${x.id}`, nombre: corto(x.nombre), eleccion: { presentacion_id: x.id, nombre: x.nombre }, es: l => l.presentacion_id === x.id }))
        : g ? g.opciones.map(o => ({ k: `o${o.id}`, nombre: o.nombre, extra: o.precio, eleccion: { opcion_id: o.id, nombre: o.nombre }, es: l => (l.elegidas || []).includes(o.id) }))
        : null
      return { plato: p, botones }
    }), [caja.menu])
  // Platos de la carta que van todos los días junto a los del menú del día.
  const fijosDia = (caja.menu?.items || []).filter(p => p.fijo_dia && !p.es_menu_dia && p.disponible && !sinPrecio(p))

  const conPartes = platosDia.some(x => x.plato.partes_dia)
  const botonesFijos = tipo => fijosDia.filter(p => !(conPartes && p.fijo_dia_tipo === 'sopa')).filter(p => !tipo || (p.fijo_dia_tipo === 'sopa' ? 'sopa' : 'seco') === tipo).map(p => {
    const n = borrador.filter(l => l.menu_item_id === p.id).reduce((a, l) => a + l.cantidad, 0)
    return (
      <button key={`f${p.id}`} className={`hoy-btn ${n ? 'con' : ''}`} onClick={() => anotarRapido(p)}>
        {p.nombre}{(p.presentaciones?.length || 0) <= 1 && <small>{pesosCorto(p.presentaciones?.[0]?.precio || p.precio)}</small>}
        {n > 0 && <b className="insignia">{n}</b>}
      </button>
    )
  })

  const puestoMax = Math.max(puestos, ...(cuenta?.items || []).map(i => i.puesto || 0), ...borrador.map(l => l.puesto || 0))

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
  // Platos que traen bebida del día y aún no la tienen: los ya enviados
  // (aunque hayan salido) y los anotados. Las bebidas se anotan juntas al
  // final y se reparten: primero una por plato y las de más, entre todos.
  const traeBebida = id => (platoDe(id)?.bebidas?.length || 0) > 0
  const enviadosSinBebida = cuenta.items.filter(i => i.menu_item_id && i.estado !== 'anulado' && !i.opciones?.bebida && traeBebida(i.menu_item_id))
  const anotadosSinBebida = borrador.filter(l => !l.bebida && traeBebida(l.menu_item_id))
  const objetivosBebida = [...enviadosSinBebida, ...anotadosSinBebida]
  const bebidasNecesarias = objetivosBebida.reduce((a, x) => a + x.cantidad, 0)
  const opcionesBebida = [...new Set(objetivosBebida.flatMap(x => platoDe(x.menu_item_id).bebidas))]
  const bebidasAnotadas = opcionesBebida.reduce((a, b) => a + (bebidasPedidas[b] || 0), 0)
  const faltanBebidas = Math.max(0, bebidasNecesarias - bebidasAnotadas)
  const sumarBebida = (b, d) => setBebidasPedidas(m => {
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
  function repartirBebidas() {
    const bolsa = opcionesBebida.flatMap(b => Array(bebidasPedidas[b] || 0).fill(b))
    const asignadas = objetivosBebida.map(() => [])
    objetivosBebida.forEach((x, k) => { while (asignadas[k].length < x.cantidad && bolsa.length) asignadas[k].push(bolsa.shift()) })
    for (let k = 0; bolsa.length && objetivosBebida.length; k++) asignadas[k % objetivosBebida.length].push(bolsa.shift())
    return asignadas.map(etiqueta)
  }
  // Pone las bebidas a los platos ya enviados y devuelve las de los anotados (por clave).
  async function guardarBebidas() {
    const etiquetas = repartirBebidas()
    const deAnotados = {}
    for (const [k, x] of objetivosBebida.entries()) {
      if (!etiquetas[k]) continue
      if (k >= enviadosSinBebida.length) { deAnotados[x.clave] = etiquetas[k]; continue }
      await escribir(`/caja/items/${refItem(x)}`, { bebida: etiquetas[k] },
        { metodo: 'PATCH', descripcion: `${titulo}: 🥤 ${etiquetas[k]} con ${x.nombre}` })
    }
    return deAnotados
  }
  async function soloBebidas() {
    try { await guardarBebidas(); setBebidasPedidas({}) } catch (e) { alert(e.message) }
    caja.recargar()
  }
  const limpiarBorrador = () => { setBorrador([]); setBebidasPedidas({}) }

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
      puesto, destino: destinoDe(plato), llevar: linea ? !!linea.llevar : llevarModo,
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
    quieto.current = listaPedido.current?.offsetHeight ?? null
    const generales = generalesDe(p, caja.menu)
    const a = armar(p, { dia: eleccion.dia, plato_dia: eleccion.plato_dia, seco: eleccion.seco, presentacion_id: eleccion.presentacion_id, elegidas: eleccion.opcion_id ? [eleccion.opcion_id] : [], llevar: llevarModo }, generales)
    // Con varias presentaciones y sin escoger una, queda pendiente de escoger.
    const sinEscoger = (p.presentaciones?.length || 0) > 1 && !eleccion.presentacion_id
    let opciones = a.opciones
    if (sinEscoger && opciones) { const { presentacion: _, ...resto } = opciones; opciones = Object.keys(resto).length ? resto : null }
    const l = { ...a, opciones, presentacion_id: sinEscoger ? null : a.presentacion_id, bebida: null, notas: null, cantidad: 1 }
    anotar(p, l)
    setDeshacer({ k: claveLinea({ ...l, menu_item_id: p.id, puesto, llevar: llevarModo }), nombre: p.nombre + (eleccion.nombre ? ` · ${eleccion.nombre}` : '') })
  }
  function deshacerUltimo() {
    if (!deshacer) return
    quieto.current = listaPedido.current?.offsetHeight ?? null
    setBorrador(bs => {
      const i = bs.findIndex(b => claveLinea(b) === deshacer.k)
      if (i < 0) return bs
      return bs.map((b, j) => (j === i ? { ...b, cantidad: b.cantidad - 1 } : b)).filter(b => b.cantidad > 0)
    })
    setDeshacer(null)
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

  async function enviar() {
    if (!borrador.length || enviando) return
    const incompleta = borrador.find(l => faltaDe(l).length)
    if (incompleta) {
      alert(`A ${incompleta.nombre} le falta escoger ${faltaDe(incompleta).join(' y ').toLowerCase()}. Tócalo y escoge.`)
      const plato = platoDe(incompleta.menu_item_id)
      if (plato) setEligiendo({ plato, linea: incompleta })
      return
    }
    if (faltanBebidas && !confirm(`Faltan ${faltanBebidas} bebida${faltanBebidas === 1 ? '' : 's'} del día por anotar (debajo de lo pedido). ¿Enviar así?`)) {
      document.getElementById('bebidas-pedido')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    setEnviando(true)
    let deAnotados = {}
    try { deAnotados = await guardarBebidas() } catch (e) { alert(e.message); setEnviando(false); return }
    const lineas = borrador.map(l => (deAnotados[l.clave] ? { ...l, bebida: deAnotados[l.clave], opciones: { ...(l.opciones || {}), bebida: deAnotados[l.clave] } } : l))
    const cuerpo = {
      client_uuid: uuid(),
      items: lineas.map(l => ({
        client_uuid: l.clave, menu_item_id: l.menu_item_id, dia: l.dia, plato_dia: l.plato_dia, seco: l.seco, presentacion_id: l.presentacion_id, elegidas: l.elegidas, sin: l.sin, extras: l.extras, adiciones: l.adiciones, bebida: l.bebida, llevar: !!l.llevar,
        cantidad: l.cantidad, notas: l.notas, puesto: l.puesto,
        // Para verlo al instante aunque no haya señal:
        nombre: l.nombre, precio: l.precio, opciones: l.opciones, destino: l.destino,
      })),
    }
    try {
      const r = await escribir(`/caja/cuentas/${refC}/comanda`, cuerpo, { descripcion: `${titulo}: comanda de ${borrador.length} plato${borrador.length === 1 ? '' : 's'}` })
      setEnviada({ numero: r.pendiente ? null : r.datos?.numero, lineas, pendiente: r.pendiente })
      limpiarBorrador()
      setPuesto(null)
    } catch (e) { alert(e.message) }
    setEnviando(false)
    caja.recargar()
  }

  async function cambiar(item, cantidad) {
    if (cantidad < item.cantidad && item.estado && item.estado !== 'entregado' && item.destino === 'cocina' && cantidad === 0
      && !confirm(`¿Quitar ${item.nombre}? Avísale a la cocina si ya lo están preparando.`)) return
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

  // Todo agrupado por puesto: lo de la mesa (compartido) y luego cada persona.
  const grupos = []
  for (let p = 0; p <= puestoMax; p++) {
    const enviados = cuenta.items.filter(i => (i.puesto || 0) === p)
    const anotados = borrador.filter(l => (l.puesto || 0) === p)
    if (enviados.length || anotados.length) grupos.push({ p, enviados, anotados })
  }
  const enCocina = cuenta.items.filter(i => ['pendiente', 'listo'].includes(i.estado) && i.menu_item_id && i.destino === 'cocina').reduce((a, i) => a + i.cantidad, 0)

  return (
    <>
      <Cabecera titulo={titulo} ayuda="cuenta" alVolver={() => navegar('/caja')}>
        {cuenta.mesa_id && <button className="icono" onClick={() => setHojaMesa(true)} aria-label="Juntar o cambiar de mesa"><Combine size={20} /></button>}
        <button className="icono" onClick={anular} aria-label="Anular cuenta"><Trash2 size={20} /></button>
      </Cabecera>

      {esDomicilio && <DatosDomicilio cuenta={cuenta} total={total} alGuardar={caja.recargar} />}
      {conmigo.length > 0 && (
        <p className="aviso otro-mesero">👥 {conmigo.map(p => p.nombre.split(' ')[0]).join(' y ')} también {conmigo.length === 1 ? 'tiene' : 'tienen'} abierta esta cuenta
          {conmigo.some(p => p.anotando) ? ` y está${conmigo.length === 1 ? '' : 'n'} anotando ${conmigo.reduce((a, p) => a + p.anotando, 0)} cosa${conmigo.reduce((a, p) => a + p.anotando, 0) === 1 ? '' : 's'} sin enviar. Pónganse de acuerdo para no pedir doble.` : '.'}</p>
      )}
      {!esDomicilio && (cuenta.abierta_por || cuenta.ultimo_por) && (
        <p className="tenue pequeño atiende">Abrió {cuenta.abierta_por?.split(' ')[0] || '—'}{cuenta.ultimo_por && cuenta.ultimo_por !== cuenta.abierta_por ? ` · último pedido: ${cuenta.ultimo_por.split(' ')[0]}` : ''}</p>
      )}
      {!esDomicilio && cuenta.para_llevar && <button className="aviso llevar-cuenta" onClick={todoParaLlevar}>🥡 <b>Todo es para llevar</b> · tocar si lo comen aquí</button>}
      {reemplazo && (
        <div className="aviso reemplazo">🔄 Toca abajo el plato nuevo para cambiar <b>{reemplazo.nombre}</b>
          <button className="boton chico" onClick={() => setReemplazo(null)}>Cancelar</button></div>
      )}
      {esDomicilio && cuenta.items.some(i => i.menu_item_id) && !cuenta.enviado_en && (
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

      {cuenta.reserva_id && (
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

      {/* Lo pedido va de primero, para encontrarlo de una. */}
      <section className="tarjeta pedido-mesa" ref={listaPedido}>
        {grupos.length === 0 && <p className="tenue">Aquí queda lo que pidan. Toca abajo un botón por cada plato que digan; lo que quiten o adicionen, se arregla tocando el plato aquí.</p>}
        {grupos.map(g => (
          <div key={g.p} className="grupo-puesto">
            <div className="grupo-titulo">
              <span className="puesto-num">{g.p || '★'}</span>
              {g.p ? `Puesto ${g.p}` : 'Para la mesa'}
            </div>
            {g.enviados.map(i => (
              <div key={refItem(i)} className={`item-cuenta ${i.pendiente ? 'pendiente-envio' : ''}`}>
                <div className="crece">
                  {i.menu_item_id && i.estado !== 'entregado' && caja.menu?.items.some(p => p.id === i.menu_item_id) ? (
                    <button className="texto-boton" onClick={() => editarEnviado(i)} aria-label={`Cambiar ${i.nombre}`}>
                      <strong>{i.cantidad > 1 && <b>{i.cantidad}× </b>}{i.nombre} <Pencil size={11} className="tenue" /></strong>
                    </button>
                  ) : <strong>{i.cantidad > 1 && <b>{i.cantidad}× </b>}{i.nombre}</strong>}
                  {(i.opciones || i.notas) && <small className="opciones-item">{[textoOpciones(i.opciones), i.notas].filter(Boolean).join(' · ')}</small>}
                  {i.cambiado_en && i.estado !== 'entregado' && <small className="tag-cambio" title={i.cambio || ''}>✏️ Cambió{i.cambio ? ` · ${i.cambio.replace(/^Antes: /, 'antes ')}` : ''}</small>}
                  <Estado item={i} domicilio={esDomicilio} alMarcar={estado => marcarPlato(i, estado)} />
                </div>
                <div className="contador">
                  <button onClick={() => cambiar(i, i.cantidad - 1)} aria-label="Menos"><Minus size={16} /></button>
                  <span>{i.cantidad}</span>
                  <button onClick={() => cambiar(i, i.cantidad + 1)} aria-label="Más"><Plus size={16} /></button>
                </div>
                <strong className="item-total">{pesos(i.precio * i.cantidad)}</strong>
              </div>
            ))}
            {g.anotados.map(l => {
              const plato = caja.menu?.items.find(p => p.id === l.menu_item_id)
              const falta = faltaDe(l)
              return (
                <div key={l.clave} className={`item-cuenta por-enviar ${falta.length ? 'con-falta' : ''}`}>
                  <button className="crece texto-boton" onClick={() => plato && setEligiendo({ plato, linea: l })}>
                    <strong>{l.nombre} <Pencil size={11} className="tenue" /></strong>
                    {(l.opciones || l.notas) && <small className="opciones-item">{[textoOpciones(l.opciones), l.notas].filter(Boolean).join(' · ')}</small>}
                    {falta.length > 0
                      ? <span className="estado-pill falta">Falta escoger {falta.join(' y ').toLowerCase()} · tocar</span>
                      : <span className="estado-pill por-enviar">Por enviar</span>}
                  </button>
                  <div className="contador">
                    <button onClick={() => cambiarLinea(l.clave, { cantidad: l.cantidad - 1 })} aria-label="Menos"><Minus size={16} /></button>
                    <span>{l.cantidad}</span>
                    <button onClick={() => cambiarLinea(l.clave, { cantidad: l.cantidad + 1 })} aria-label="Más"><Plus size={16} /></button>
                  </div>
                  <strong className="item-total">{pesos(l.precio * l.cantidad)}</strong>
                </div>
              )
            })}
          </div>
        ))}
        {enCocina > 0 && <small className="tenue en-cocina-resumen"><ChefHat size={13} /> {enCocina} en cocina</small>}
      </section>

      {conCocina && platosDia.length + fijosDia.length > 0 && (
        <section className="hoy-rapido">
          {fijosDia.length > 0 && !platosDia.some(x => x.plato.es_menu_dia) && <div className="hoy-botones">{botonesFijos()}</div>}
          {platosDia.map(({ plato: p, botones: opciones }) => {
            const cuantos = f => borrador.filter(l => (l.menu_item_id === p.id || p.partes_dia) && f(l)).reduce((a, l) => a + l.cantidad, 0)
            const botones = (opciones || [{ k: 'solo', nombre: p.nombre, es: () => true }])
              .map(b => ({ ...b, n: cuantos(b.es), tocar: () => (b.secos || b.con ? setSecoDe(s => (s === b.k ? null : b.k)) : anotarRapido(p, b.eleccion)) }))
            const conSeco = botones.find(b => (b.secos || b.con) && b.k === secoDe)
            // Menú del día: sopas y secos aparte, con los fijos en el suyo.
            const conFijos = p === platosDia.find(x => x.plato.es_menu_dia)?.plato
            const grupos = p.partes_dia || p.platos_dia?.length
              ? TIPOS_DIA.map(([k, titulo]) => ({ k, titulo, lista: botones.filter(b => (b.tipo === 'sopa' ? 'sopa' : 'seco') === k) }))
                .filter(g => g.lista.length || (conFijos && botonesFijos(g.k).length))
              : [{ k: 'todos', lista: botones }]
            const panelSeco = () => conSeco.con ? (
                  <div className="hoy-secos">
                    <small><b>{conSeco.nombre}</b> · ¿{conSeco.titulo}?</small>
                    <div className="hoy-botones">
                      {conSeco.con.map(o => {
                        const n = cuantos(o.es)
                        return (
                          <button key={o.nombre} className={`hoy-btn ${n ? 'con' : ''} ${o.luego ? 'luego' : ''}`} onClick={() => (o.fija ? anotarRapido(platoDe(o.fija)) : anotarRapido(p, o.eleccion))}>
                            {o.nombre}{o.detalle && <small>{o.detalle}</small>}{n > 0 && <b className="insignia">{n}</b>}
                          </button>
                        )
                      })}
                    </div>
                  </div>
            ) : (
                  <div className="hoy-secos">
                    <small><b>{conSeco.nombre}</b> con seco de…</small>
                    <div className="hoy-botones">
                      {conSeco.secos.map(s => {
                        const n = cuantos(l => conSeco.es(l) && l.seco === s)
                        return (
                          <button key={s} className={`hoy-btn ${n ? 'con' : ''}`} onClick={() => anotarRapido(p, { ...conSeco.eleccion, seco: s, nombre: `${conSeco.nombre} · ${s}` })}>
                            {s}{n > 0 && <b className="insignia">{n}</b>}
                          </button>
                        )
                      })}
                      <button className="hoy-btn luego" onClick={() => anotarRapido(p, conSeco.eleccion)}>
                        Aún no sabe{cuantos(l => conSeco.es(l) && !l.seco) > 0 && <b className="insignia">{cuantos(l => conSeco.es(l) && !l.seco)}</b>}
                      </button>
                    </div>
                  </div>
            )
            return (
              <div key={p.id} className="hoy-plato">
                {(opciones || p.es_menu_dia) && (
                  <small className="hoy-nombre">{p.nombre}
                    {p.es_menu_dia && <button className="hoy-cambiar" onClick={() => setHojaPlatos(true)}><Pencil size={11} /> {opciones ? 'Cambiar los de hoy' : 'Escoger los de hoy'}</button>}
                  </small>
                )}
                {grupos.map(g => (
                  <div key={g.k} className="hoy-grupo">
                    {g.titulo && <small className="hoy-tipo">{g.titulo}</small>}
                    <div className="hoy-botones">
                      {g.lista.map(b => (
                        <button key={b.k} className={`hoy-btn ${b.n ? 'con' : ''} ${conSeco === b ? 'abierto' : ''}`} aria-expanded={b.secos || b.con ? conSeco === b : undefined} onClick={b.tocar}>
                          {b.nombre}{b.detalle && <small>{b.detalle}</small>}{!opciones && <small>{pesosCorto(p.precio)}</small>}{b.extra > 0 && <small> +{pesosCorto(b.extra)}</small>}
                          {b.n > 0 && <b className="insignia">{b.n}</b>}
                        </button>
                      ))}
                      {conFijos && botonesFijos(g.titulo ? g.k : null)}
                    </div>
                    {g.lista.includes(conSeco) && panelSeco()}
                  </div>
                ))}
              </div>
            )
          })}
        </section>
      )}

      {bebidasNecesarias > 0 && (
        <section id="bebidas-pedido" className="tarjeta bebidas-pedido">
          <div className="fila-titulo">
            <strong>🥤 ¿Qué bebidas pidieron?</strong>
            <small className={faltanBebidas ? 'aviso-texto' : 'positivo'}>{faltanBebidas ? `${bebidasAnotadas} de ${bebidasNecesarias} · faltan ${faltanBebidas}` : `${bebidasAnotadas} anotada${bebidasAnotadas === 1 ? '' : 's'} ✓`}</small>
          </div>
          <small className="tenue">{bebidasNecesarias === 1 ? 'Un plato' : `${bebidasNecesarias} platos`} sin bebida{enviadosSinBebida.length ? ` (${enviadosSinBebida.reduce((a, i) => a + i.cantidad, 0)} ya enviado${enviadosSinBebida.reduce((a, i) => a + i.cantidad, 0) === 1 ? '' : 's'})` : ''}. Se reparten solas en los platos.</small>
          {opcionesBebida.map(b => (
            <div key={b} className="bebida-fila">
              <span className="crece">{b}</span>
              <div className="contador grande">
                <button onClick={() => sumarBebida(b, -1)} disabled={!bebidasPedidas[b]} aria-label={`Una ${b} menos`}><Minus size={18} /></button>
                <span>{bebidasPedidas[b] || 0}</span>
                <button onClick={() => sumarBebida(b, 1)} aria-label={`Una ${b} más`}><Plus size={18} /></button>
              </div>
            </div>
          ))}
          {bebidasAnotadas > bebidasNecesarias && <small className="tenue">{bebidasAnotadas - bebidasNecesarias} de más: van repartidas como bebida extra.</small>}
          {!anotadosSinBebida.length && bebidasAnotadas > 0 && (
            <button className="boton primario" onClick={soloBebidas}><Check size={18} /> Anotar bebidas en lo ya pedido</button>
          )}
        </section>
      )}


      <div className={`puestos ${esDomicilio ? 'oculto' : ''}`}>
        <span className="tenue">Para:</span>
        <button className={`chip ${puesto === null ? 'activo' : ''}`} onClick={() => setPuesto(null)}>La mesa</button>
        {Array.from({ length: puestoMax }, (_, k) => k + 1).map(n => (
          <button key={n} className={`chip puesto-chip ${puesto === n ? 'activo' : ''}`} onClick={() => setPuesto(n)}>{n}</button>
        ))}
        <button className="chip" onClick={() => { setPuestos(puestoMax + 1); setPuesto(puestoMax + 1) }} aria-label="Otro puesto"><Plus size={14} /></button>
        <button className={`chip llevar ${llevarModo ? 'activo' : ''}`} onClick={() => setLlevarModo(v => !v)}>🥡 {llevarModo ? 'Para llevar ✓' : 'Llevar'}</button>
      </div>
      {!esDomicilio && !cuenta.para_llevar && (
        <button className="texto-boton tenue pequeño llevar-todo" onClick={todoParaLlevar}>🥡 ¿Todo es para llevar? Toca aquí</button>
      )}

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
      <div className={`platos ${borrador.length ? 'con-envio' : ''}`}>
        {platos.map(p => {
          const n = (usados[p.id] || 0) + borrador.filter(l => l.menu_item_id === p.id).reduce((a, l) => a + l.cantidad, 0)
          const conPrecio = (p.presentaciones || []).filter(x => x.precio > 0)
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

      {deshacer && (
        <div className="toast-deshacer">
          <span className="crece">+1 {deshacer.nombre}</span>
          <button onClick={deshacerUltimo}>Deshacer</button>
        </div>
      )}

      {borrador.length > 0 ? (
        <div className="barra-cobro envio">
          <button className="boton secundario" onClick={() => confirm('¿Borrar lo anotado sin enviar?') && limpiarBorrador()} aria-label="Borrar lo anotado"><X size={18} /></button>
          <button className="boton primario crece enviar-cocina" disabled={enviando} onClick={enviar}>
            <Send size={18} /> {borrador.some(l => l.destino === 'cocina') ? 'Enviar a cocina' : 'Enviar a barra'} ({borrador.reduce((a, l) => a + l.cantidad, 0)}) · {pesosCorto(totalBorrador)}
          </button>
        </div>
      ) : (
        <div className="barra-cobro">
          <div><small>{anticipo > 0 ? `Total · menos anticipo ${pesosCorto(anticipo)}` : 'Total'}</small><strong>{pesos(Math.max(0, total - anticipo))}</strong></div>
          {esMesero
            ? <small className="tenue cobra-encargado">Para cobrar,<br />avísale al encargado</small>
            : <button className="boton exito" disabled={!total} onClick={abrirCobro}><Wallet size={18} /> Cobrar</button>}
        </div>
      )}

      {hojaPlatos && (
        <Hoja titulo="Platos de hoy" alCerrar={() => setHojaPlatos(false)}>
          <PlatosDeHoy negocioId={negocioId} alCambiar={caja.recargar} />
        </Hoja>
      )}
      {eligiendo && (
        <ElegirPlato plato={eligiendo.plato}
          inicial={eligiendo.linea && eligiendo.linea.clave && !eligiendo.enviado && eligiendo.linea.cantidad > 1 ? { ...eligiendo.linea, cantidad: 1 } : eligiendo.linea} generales={generalesDe(eligiendo.plato, caja.menu)}
          repartir={!eligiendo.enviado && !(eligiendo.linea && !eligiendo.nuevoConModo)}
          conBebida={!!eligiendo.enviado && !eligiendo.nuevo}
          textoBoton={eligiendo.enviado ? (eligiendo.nuevo ? 'Cambiar' : 'Guardar cambio') : eligiendo.linea && !eligiendo.nuevoConModo ? 'Guardar' : 'Agregar'}
          puestos={eligiendo.enviado && !esDomicilio ? puestoMax : 0}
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
                anotar(eligiendo.plato, { ...l, puesto: orig.puesto })
              } else {
                setBorrador(bs => bs.map(b => (b.clave === eligiendo.linea.clave ? { ...b, ...l, clave: b.clave, puesto: b.puesto } : b)))
              }
            } else anotar(eligiendo.plato, l)
            setEligiendo(null)
          }} />
      )}

      {hojaMesa && <JuntarMesas cuenta={cuenta} caja={caja} refC={refC} alCerrar={() => setHojaMesa(false)} />}

      {enviada && <ComandaEnviada comanda={enviada} titulo={titulo} alCerrar={() => setEnviada(null)} />}

      {cobrando && (
        <Cobrar negocioId={negocioId} cuenta={cuenta} titulo={titulo} total={total} anticipo={anticipo}
          alCerrar={() => setCobrando(false)}
          alCobrar={() => { setCobrando(false); limpiarBorrador(); caja.recargar(); navegar('/caja') }} />
      )}
    </>
  )
}

function Estado({ item, domicilio, alMarcar }) {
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
      </span>
    )
  }
  if (item.estado === 'entregado') return (
    <span className="estado-fila">
      <span className="estado-pill entregado"><Check size={11} /> {hecho}</span>
      <button className="texto-boton deshacer" onClick={() => confirm(`¿${item.nombre} todavía no ha salido? Vuelve a aparecer en la cocina.`) && alMarcar('pendiente')}>Deshacer</button>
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
  const linea = l => `${l.cantidad}× ${l.nombre}${l.puesto ? ` (P${l.puesto})` : ''}${l.opciones ? ` — ${textoOpciones(l.opciones)}` : ''}${l.notas ? ` — ${l.notas}` : ''}`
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
        <span className="crece">✓ {comanda.pendiente ? 'Guardada, se envía al volver la señal' : `Comanda${comanda.numero ? ` #${comanda.numero}` : ''} enviada`}</span>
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
function JuntarMesas({ cuenta, caja, refC, alCerrar }) {
  const [unidas, setUnidas] = useState(cuenta.mesas_unidas || [])
  const [guardando, setGuardando] = useState(false)
  const ocupadas = new Set((caja.estado?.cuentas || []).filter(c => c !== cuenta).flatMap(c => [c.mesa_id, ...(c.mesas_unidas || [])]))
  const mesas = (caja.mesas?.mesas || []).filter(m => m.id !== cuenta.mesa_id)
  const libres = mesas.filter(m => !ocupadas.has(m.id))
  const alterna = id => setUnidas(u => (u.includes(id) ? u.filter(x => x !== id) : [...u, id]))
  async function guardar(cuerpo, texto) {
    setGuardando(true)
    try { await escribir(`/caja/cuentas/${refC}`, cuerpo, { metodo: 'PATCH', descripcion: texto }); caja.recargar(); alCerrar() }
    catch (e) { alert(e.message); setGuardando(false) }
  }
  return (
    <Hoja titulo="Juntar o cambiar de mesa" alCerrar={alCerrar}>
      <h3>Juntar con (grupo grande)</h3>
      <p className="tenue pequeño">Las mesas juntadas quedan con esta misma cuenta y se ven unidas en el plano.</p>
      <div className="chips">
        {mesas.filter(m => !ocupadas.has(m.id) || unidas.includes(m.id)).map(m => (
          <button key={m.id} className={`chip ${unidas.includes(m.id) ? 'activo' : ''}`} onClick={() => alterna(m.id)}>{m.nombre}</button>
        ))}
      </div>
      <button className="boton primario grande" disabled={guardando} onClick={() => guardar({ mesas_unidas: unidas }, 'Juntar mesas')}>Guardar</button>
      <h3>Pasar la cuenta a otra mesa</h3>
      <p className="tenue pequeño">Si se cambiaron de mesa.</p>
      <div className="chips">
        {libres.filter(m => !unidas.includes(m.id)).map(m => (
          <button key={m.id} className="chip" disabled={guardando}
            onClick={() => confirm(`¿Pasar la cuenta a ${m.nombre}?`) && guardar({ mesa_id: m.id }, `Pasar a ${m.nombre}`)}>{m.nombre}</button>
        ))}
      </div>
    </Hoja>
  )
}
