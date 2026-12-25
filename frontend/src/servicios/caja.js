// Estado de la caja con lo que está pendiente por enviar ya aplicado, para
// que el encargado vea sus mesas al día aunque no tenga señal.
import { useMemo } from 'react'
import { porCobrar, JUGO_EXTRA, JARRA_EXTRA, recortarBebidas, sinOpciones } from './platos'
import { useDatos, usePendientes, sesion } from './api'

const vacioResumen = base => ({
  base, ventas_total: 0, por_metodo: { efectivo: 0, tarjeta: 0, transferencia: 0, fiado: 0 }, abonos: { total: 0, efectivo: 0, tarjeta: 0, transferencia: 0, lista: [] },
  propinas: { total: 0, cuentas: 0, efectivo: 0 }, transferencias_por_cuenta: [], gastos_total: 0, gastos_cantidad: 0, efectivo_esperado: base,
  cuentas_pagadas: 0, ticket_promedio: 0, cuentas_abiertas: 0, cuentas_abiertas_total: 0, platos_top: [],
})

// Igual que en el servidor: el encargado ve cuánto entrega desde las 5 p. m.
// hasta la madrugada, o a cualquier hora si la caja quedó abierta de ayer.
const diaNegocio = f => new Date(new Date(f).getTime() - 11 * 3600000).toISOString().slice(0, 10)
// La caja de un día anterior hay que cerrarla antes de abrir la de hoy.
export const esDeAntes = turno => diaNegocio(turno.abierto_en) < diaNegocio(Date.now())
export function yaSeEntrega(turno) {
  const hora = new Date(Date.now() - 5 * 3600000).getUTCHours()
  return hora >= 17 || hora < 6 || esDeAntes(turno)
}

// Efectivo que entra o sale sin señal, en el resumen que recibe el encargado.
const moverEfectivo = (r, monto) => { for (const k of ['en_caja', 'a_entregar']) if (r[k] != null) r[k] += monto }

export const refCuenta = c => c.client_uuid || String(c.id)
export const refItem = i => i.client_uuid || String(i.id)
export const totalDe = c => c.items.reduce((a, i) => a + i.precio * i.cantidad, 0)
const coincide = (c, ref) => c.client_uuid === ref || String(c.id) === ref

// Lo mismo que hace el servidor al cambiar el pedido: deja las líneas
// "Jugo extra" y "Jarra extra" en las bebidas adicionales que se cobran.
function cuadrarExtras(cuenta, { precio_bebida_extra: precio = 0, precio_jarra_extra: precioJarra = 0 }) {
  const cobro = porCobrar(cuenta.items.filter(i => i.menu_item_id && !['anulado', 'por_confirmar'].includes(i.estado)))
  for (const [nombre, extra, vale] of [[JUGO_EXTRA, precio > 0 ? cobro.jugos : 0, precio], [JARRA_EXTRA, precioJarra > 0 ? cobro.jarras : 0, precioJarra]]) {
    const linea = cuenta.items.find(i => !i.menu_item_id && i.nombre === nombre)
    if (linea && extra) linea.cantidad = extra
    else if (linea) cuenta.items = cuenta.items.filter(i => i !== linea)
    else if (extra) cuenta.items.push({ id: null, menu_item_id: null, nombre, precio: vale, cantidad: extra, estado: 'entregado', pendiente: true })
  }
}

export function aplicarPendientes(estado, pendientes, negocioId) {
  if (!estado) return estado
  let e = structuredClone(estado)
  const esDeAqui = p => Number(p.cuerpo.negocio_id) === Number(negocioId)

  for (const p of pendientes) {
    if (p.error) continue
    const b = p.cuerpo
    const m = p.ruta.match(/^\/caja\/cuentas\/([^/]+)\/(items|pagar|anular|comanda|entregar|estado-items)$/)
    if (p.ruta === '/caja/abrir' && esDeAqui(p) && !e.turno) {
      e = { turno: { id: null, local: true, base_inicial: Number(b.base_inicial), abierto_en: new Date(p.creado).toISOString() },
            resumen: vacioResumen(Number(b.base_inicial)), cuentas: [], gastos: [] }
    } else if (!e.turno) {
      continue
    } else if (p.ruta === '/caja/cuentas' && esDeAqui(p)) {
      if (!e.cuentas.some(c => c.client_uuid === b.client_uuid)) {
        e.cuentas.push({ id: null, client_uuid: b.client_uuid, mesa_id: b.tipo === 'domicilio' ? null : b.mesa_id || null, nombre: b.nombre || null,
          tipo: b.tipo || (b.mesa_id ? 'mesa' : 'barra'), telefono: b.telefono || null, direccion: b.direccion || null,
          pago_previsto: b.pago_previsto || null, mesas_unidas: [], para_llevar: !!b.para_llevar, para_cuando: b.para_cuando || null,
          abierta_en: new Date(p.creado).toISOString(), items: [], pendiente: true })
      }
    } else if (p.ruta === '/caja/gastos' && esDeAqui(p)) {
      e.gastos.unshift({ id: null, client_uuid: b.client_uuid, monto: Number(b.monto), descripcion: b.descripcion,
        creado_en: new Date(p.creado).toISOString(), pendiente: true })
      e.resumen.gastos_total += Number(b.monto)
      moverEfectivo(e.resumen, -Number(b.monto))
      e.resumen.gastos_cantidad++
    } else if (m) {
      const cuenta = e.cuentas.find(c => coincide(c, m[1]))
      if (!cuenta) continue
      if (m[2] === 'comanda') {
        // Comanda enviada sin señal: se ve en la cuenta como "en cocina".
        for (const l of b.items || []) {
          if (cuenta.items.some(i => i.client_uuid === l.client_uuid)) continue
          cuenta.items.push({ id: null, client_uuid: l.client_uuid, menu_item_id: l.menu_item_id, nombre: l.nombre,
            precio: Number(l.precio), cantidad: Number(l.cantidad) || 1, notas: l.notas || null, opciones: l.adicionales ? { ...l.opciones, adicionales: l.adicionales } : l.opciones || null,
            puesto: l.puesto || null, destino: l.destino || 'cocina', trae_bebida: !!l.trae_bebida, estado: 'pendiente', creado_en: new Date(p.creado).toISOString(), pendiente: true })
        }
        cuadrarExtras(cuenta, e)
      } else if (m[2] === 'entregar') {
        for (const i of cuenta.items) {
          if (b.ids && !b.ids.includes(i.id)) continue
          if (i.estado === 'listo' || (b.todo && i.estado === 'pendiente')) i.estado = 'entregado'
        }
      } else if (m[2] === 'estado-items') {
        for (const i of cuenta.items) {
          if (!(b.ids || []).includes(i.id)) continue
          if (b.estado === 'entregado' && ['pendiente', 'listo'].includes(i.estado)) i.estado = 'entregado'
          if (b.estado === 'listo' && ['pendiente', 'entregado'].includes(i.estado)) i.estado = 'listo'
          if (b.estado === 'pendiente' && ['listo', 'entregado'].includes(i.estado)) i.estado = 'pendiente'
        }
      } else if (m[2] === 'items') {
        if (!cuenta.items.some(i => i.client_uuid === b.client_uuid)) {
          cuenta.items.push({ id: null, client_uuid: b.client_uuid, menu_item_id: b.menu_item_id, nombre: b.nombre,
            precio: Number(b.precio), cantidad: Number(b.cantidad) || 1, notas: b.notas || null, opciones: b.opciones || null,
            puesto: b.puesto || null, destino: b.destino || null, estado: b.menu_item_id ? 'pendiente' : 'entregado', pendiente: true })
        }
      } else if (m[2] === 'pagar') {
        e.cuentas = e.cuentas.filter(c => c !== cuenta)
        if (e.resumen.por_metodo) {
          for (const pago of b.pagos || []) e.resumen.por_metodo[pago.metodo] = (e.resumen.por_metodo[pago.metodo] || 0) + Number(pago.monto)
          e.resumen.ventas_total += totalDe(cuenta) - (Number(b.descuento) || 0)
          e.resumen.cuentas_pagadas++
        } else for (const pago of b.pagos || []) if (pago.metodo === 'efectivo') moverEfectivo(e.resumen, Number(pago.monto))
        if (b.propina?.metodo === 'efectivo' && e.resumen.propinas) e.resumen.propinas.efectivo += Number(b.propina.monto)
        if (b.propina && 'total' in (e.resumen.propinas || {})) { e.resumen.propinas.total += Number(b.propina.monto); e.resumen.propinas.cuentas++ }
      } else {
        e.cuentas = e.cuentas.filter(c => c !== cuenta)
      }
    } else if (/^\/caja\/cuentas\/[^/]+\/enviado$/.test(p.ruta)) {
      const c = e.cuentas.find(x => coincide(x, p.ruta.split('/')[3]))
      if (c) { c.enviado_en = c.enviado_en || new Date(p.creado).toISOString(); for (const i of c.items) if (['pendiente', 'listo'].includes(i.estado)) i.estado = 'entregado' }
    } else if (/^\/caja\/cuentas\/[^/]+$/.test(p.ruta) && p.metodo === 'PATCH') {
      const c = e.cuentas.find(x => coincide(x, p.ruta.split('/')[3]))
      if (c) {
        if (b.mesa_id || b.mesas_unidas) {
          if (b.mesas_unidas || (b.mesa_id && b.mesa_id !== c.mesa_id)) c.mesas_unidas = b.mesas_unidas || []
          if (b.mesa_id) { c.mesa_id = b.mesa_id; c.tipo = 'mesa' }
          c.mesas_unidas = (c.mesas_unidas || []).filter(x => x !== c.mesa_id)
          // La cuenta vacía que hubiera en esa mesa se va.
          const suyas = [c.mesa_id, ...c.mesas_unidas]
          e.cuentas = e.cuentas.filter(o => o === c || o.items.length || !suyas.some(x => x === o.mesa_id || (o.mesas_unidas || []).includes(x)))
        }
        for (const k of ['nombre', 'telefono', 'direccion', 'pago_previsto', 'para_llevar', 'para_cuando']) if (b[k] !== undefined) c[k] = b[k]
        if (b.para_llevar === false) c.para_cuando = null
        if (b.bebidas_llevadas) c.bebidas_llevadas = { ...c.bebidas_llevadas, ...b.bebidas_llevadas }
      }
    } else if (/^\/clientes\/\d+\/abonos$/.test(p.ruta) && esDeAqui(p) && !b.directo && e.resumen) {
      if (!e.resumen.abonos) { if (b.metodo === 'efectivo') moverEfectivo(e.resumen, Number(b.monto)) }
      else if (b.metodo in e.resumen.abonos) { e.resumen.abonos[b.metodo] += Number(b.monto); e.resumen.abonos.total += Number(b.monto) }
    } else if (p.ruta.startsWith('/caja/items/')) {
      const ref = p.ruta.slice('/caja/items/'.length)
      for (const c of e.cuentas) {
        const item = c.items.find(i => coincide(i, ref))
        if (item) {
          if ('adicionales' in b && !b.linea) item.opciones = { ...(item.opciones || {}), adicionales: b.adicionales || undefined }
          if ('bebida' in b && !b.linea) item.opciones = { ...(item.opciones || {}), bebida: b.bebida }
          if (b.cantidad > 0 && !b.linea && item.trae_bebida && item.opciones?.bebida) item.opciones = { ...item.opciones, bebida: recortarBebidas(item.opciones.bebida, item.cantidad, Number(b.cantidad)) }
          if (b.cantidad != null) item.cantidad = Number(b.cantidad)
          c.items = c.items.filter(i => i.cantidad > 0)
          cuadrarExtras(c, e)
        }
      }
    } else if (p.ruta === '/caja/base' && esDeAqui(p)) {
      const dif = Number(b.base_inicial) - Number(e.turno.base_inicial)
      e.turno.base_inicial = Number(b.base_inicial)
      e.resumen.base = Number(b.base_inicial)
      if (!e.resumen.por_metodo && e.resumen.en_caja != null) e.resumen.en_caja += dif
    } else if (p.ruta === '/caja/cerrar' && esDeAqui(p)) {
      const base = e.turno.base_inicial
      const quedo = b.efectivo_contado != null ? Math.min(base, Number(b.efectivo_contado)) : Math.max(0, base + Math.min(0, e.resumen.a_entregar || 0))
      e = { turno: null, base_sugerida: quedo, quedo, cerrado_local: true }
    }
  }
  if (e.resumen?.por_metodo) { // la plata del turno solo la recibe Yoni
    e.resumen.efectivo_esperado = e.resumen.base + e.resumen.por_metodo.efectivo + (e.resumen.abonos?.efectivo || 0) - e.resumen.gastos_total
    e.resumen.en_caja = e.resumen.efectivo_esperado
    e.resumen.a_entregar = e.resumen.efectivo_esperado - e.resumen.base
  }
  if (e.resumen && 'a_entregar' in e.resumen) {
    e.resumen.cuentas_abiertas = e.cuentas.length
    e.resumen.cuentas_abiertas_total = e.cuentas.reduce((a, c) => a + totalDe(c), 0)
  }
  return e
}

// Negocio con el que trabaja la caja: el del encargado, o el que eligió Yoni.
export function negocioCaja() {
  const u = sesion.usuario()
  if (u?.negocio_id) return Number(u.negocio_id)
  return Number(localStorage.getItem('negocio_caja')) || null
}

export function useCaja(negocioId) {
  const estado = useDatos(negocioId ? `/caja/estado?negocio_id=${negocioId}` : null)
  const mesas = useDatos(negocioId ? `/mesas?negocio_id=${negocioId}` : null)
  const menu = useDatos(negocioId ? `/menu?negocio_id=${negocioId}` : null)
  // Si se acabaron todas las carnes de un plato, el plato está agotado.
  const carta = useMemo(() => menu.datos && { ...menu.datos, items: menu.datos.items.map(i => (i.disponible && sinOpciones(i) ? { ...i, disponible: false } : i)) }, [menu.datos])
  const pendientes = usePendientes()
  const combinado = useMemo(
    () => aplicarPendientes(estado.datos, pendientes, negocioId),
    [estado.datos, pendientes, negocioId]
  )
  return {
    estado: combinado, mesas: mesas.datos, menu: carta,
    cargando: estado.cargando && !estado.datos, desdeCache: estado.desdeCache, en: estado.en,
    error: estado.error,
    recargar: () => { estado.recargar(); mesas.recargar(); menu.recargar() },
  }
}

export const rutasEsenciales = negocioId => [
  `/caja/estado?negocio_id=${negocioId}`, `/mesas?negocio_id=${negocioId}`, `/menu?negocio_id=${negocioId}`,
]
