// Menú del día: lo que se escribe queda de una vez en el celular, día por día,
// y se manda al servidor cuando se cierra el día. Sin señal (o si se cierra la
// app) no se pierde: se manda solo apenas vuelva la conexión.
import { useSyncExternalStore } from 'react'
import { pedir, guardarLeido, sesion, ErrorRed } from './api'

const CLAVE = 'menu-dia-borrador'
export const rutaMenu = negocioId => `/menu-ciclo?negocio_id=${negocioId}`

// { [negocioId]: { dias: { [fecha]: { platos, v, listo } }, domingo?: { valor, v }, error? } }
let borradores = {}
try { borradores = JSON.parse(localStorage.getItem(CLAVE)) || {} } catch { /* dañado: se empieza vacío */ }
let version = Date.now()
let enviando = false
const oyentes = new Set(), alGuardar = new Set()

function poner(negocioId, f) {
  const n = f({ dias: {}, ...borradores[negocioId] })
  borradores = { ...borradores, [negocioId]: n }
  if (!Object.keys(n.dias).length && !n.domingo) delete borradores[negocioId]
  try { localStorage.setItem(CLAVE, JSON.stringify(borradores)) } catch { /* sin espacio: sigue en memoria */ }
  oyentes.forEach(o => o())
}

export const useBorrador = negocioId => useSyncExternalStore(
  f => { oyentes.add(f); return () => oyentes.delete(f) }, () => borradores[negocioId])
// Avisa con el menú completo que devuelve el servidor al guardar.
export const cuandoGuarde = f => { alGuardar.add(f); return () => alGuardar.delete(f) }

export const leFalta = platos => platos.find(p => p.tipo === 'menu' && !p.sopa?.trim() && p.seco?.trim())

export const escribirDia = (negocioId, fecha, platos) =>
  poner(negocioId, b => ({ ...b, error: null, dias: { ...b.dias, [fecha]: { platos, v: ++version, listo: false } } }))

export function guardarDias(negocioId, dias) {
  poner(negocioId, b => ({ ...b, error: null, dias: { ...b.dias, ...Object.fromEntries(Object.entries(dias).map(([f, platos]) => [f, { platos, v: ++version, listo: true }])) } }))
  return enviarMenus()
}
export function guardarDomingo(negocioId, valor) {
  poner(negocioId, b => ({ ...b, error: null, domingo: { valor, v: ++version } }))
  return enviarMenus()
}
// Lo que se quedó escrito sin cerrar el día. A un menú sin sopa o sin seco le falta: no se manda.
export function cerrarPendientes(negocioId) {
  const sueltos = Object.entries(borradores[negocioId]?.dias || {}).filter(([, d]) => !d.listo && !leFalta(d.platos))
  if (sueltos.length) guardarDias(negocioId, Object.fromEntries(sueltos.map(([f, d]) => [f, d.platos])))
}
// Lo que trae el seco (uno solo para todos). Con señal: lanza el error si no se pudo.
export async function guardarSecoTrae(negocioId, seco_incluye) {
  const r = await pedir('PUT', '/menu-ciclo', { negocio_id: Number(negocioId), seco_incluye })
  guardarLeido(rutaMenu(negocioId), r)
  alGuardar.forEach(f => f(Number(negocioId), r))
}
export const descartarBorrador = negocioId => poner(negocioId, () => ({ dias: {} }))

export async function enviarMenus() {
  if (enviando || !sesion.token()) return
  enviando = true
  let otraVez = false
  try {
    for (const [negocioId, b] of Object.entries(borradores)) {
      const van = Object.entries(b.dias).filter(([, d]) => d.listo)
      if (b.error || (!van.length && !b.domingo)) continue
      try {
        const r = await pedir('PUT', '/menu-ciclo', {
          negocio_id: Number(negocioId), cambios: Object.fromEntries(van.map(([f, d]) => [f, d.platos])),
          ...(b.domingo ? { salta_domingo: b.domingo.valor } : {}),
        })
        guardarLeido(rutaMenu(negocioId), r)
        alGuardar.forEach(f => f(Number(negocioId), r))
        // Sale del borrador solo lo que no cambió mientras se mandaba.
        poner(negocioId, x => {
          const dias = { ...x.dias }
          for (const [f, d] of van) if (dias[f]?.v === d.v) delete dias[f]
          return { ...x, dias, sinRed: false, domingo: x.domingo?.v === b.domingo?.v ? undefined : x.domingo }
        })
        otraVez = Object.values(borradores[negocioId]?.dias || {}).some(d => d.listo) || !!borradores[negocioId]?.domingo
      } catch (e) {
        if (e instanceof ErrorRed) { if (!b.sinRed) poner(negocioId, x => ({ ...x, sinRed: true })); break }
        // Caída del servidor (se está actualizando): se reintenta. Un rechazo se muestra.
        if (e.estado < 500 && e.estado !== 401) poner(negocioId, x => ({ ...x, error: e.message }))
      }
    }
  } finally { enviando = false }
  if (otraVez) return enviarMenus()
}
window.addEventListener('online', enviarMenus)
setInterval(enviarMenus, 15000)
enviarMenus()
