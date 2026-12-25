// Capa de datos con soporte sin conexión.
//
// - Lecturas (useDatos): muestran al instante lo último guardado en el
//   celular (IndexedDB) y luego lo reemplazan con lo del servidor. Sin
//   señal, la pantalla sigue funcionando con lo guardado.
// - Escrituras (escribir): llevan un client_uuid. Si no hay señal, quedan
//   en una cola y se envían solas al volver la conexión; el servidor ignora
//   los duplicados por ese uuid, así que reintentar nunca duplica dinero.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { createStore, get, set, del, entries, clear } from 'idb-keyval'

const cacheStore = createStore('yoniwork-cache', 'datos')
const colaStore = createStore('yoniwork-cola', 'pendientes')

export class ErrorRed extends Error {}
export class ErrorApi extends Error {
  constructor(mensaje, estado) { super(mensaje); this.estado = estado }
}

export const uuid = () =>
  crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = (Math.random() * 16) | 0
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
      })

// ---------- sesión ----------
export const sesion = {
  token: () => localStorage.getItem('token'),
  usuario: () => { try { return JSON.parse(localStorage.getItem('usuario')) } catch { return null } },
  guardar(token, usuario) {
    localStorage.setItem('token', token)
    localStorage.setItem('usuario', JSON.stringify(usuario))
  },
  async cerrar() {
    localStorage.removeItem('token')
    localStorage.removeItem('usuario')
    await clear(cacheStore).catch(() => {})
    window.dispatchEvent(new Event('sesion-cerrada'))
  },
}

// Si a la persona le cambiaron el rol o el negocio, el servidor manda un
// token nuevo: se guarda y la app vuelve a cargar con lo que ahora le toca.
function revisarTokenNuevo(resp) {
  const nuevo = resp.headers.get('X-Token-Nuevo')
  if (!nuevo || nuevo === sesion.token()) return
  try {
    const datos = JSON.parse(atob(nuevo.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    const antes = sesion.usuario() || {}
    sesion.guardar(nuevo, { ...antes, nombre: datos.nombre, rol: datos.rol, negocio_id: datos.negocio_id })
    clear(cacheStore).catch(() => {})
    if (antes.rol !== datos.rol || antes.negocio_id !== datos.negocio_id) {
      alert(datos.rol === 'admin' ? 'Ahora tienes acceso de administrador.' : `Te cambiaron el acceso: ahora eres ${datos.rol}.`)
      window.location.replace('/')
    }
  } catch { /* token raro: se ignora */ }
}

// ---------- HTTP ----------
export async function pedir(metodo, ruta, cuerpo) {
  let resp
  try {
    resp = await fetch('/api' + ruta, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        ...(sesion.token() ? { Authorization: 'Bearer ' + sesion.token() } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    })
  } catch {
    throw new ErrorRed('Sin conexión')
  }
  const datos = await resp.json().catch(() => ({}))
  revisarTokenNuevo(resp)
  if (resp.status === 401 && ruta !== '/auth/login') sesion.cerrar()
  if (!resp.ok) throw new ErrorApi(datos.error || 'Algo salió mal', resp.status)
  return datos
}

// ---------- lecturas con caché ----------
export async function leer(ruta) {
  try {
    const datos = await pedir('GET', ruta)
    set(ruta, { datos, en: Date.now() }, cacheStore).catch(() => {})
    return { datos, desdeCache: false }
  } catch (e) {
    if (!(e instanceof ErrorRed)) throw e
    const guardado = await get(ruta, cacheStore)
    if (!guardado) throw e
    return { datos: guardado.datos, desdeCache: true, en: guardado.en }
  }
}

// Lo que ya devolvió el servidor al guardar queda como lo último leído.
export const guardarLeido = (ruta, datos) => set(ruta, { datos, en: Date.now() }, cacheStore).catch(() => {})

export function useDatos(ruta) {
  const [estado, setEstado] = useState({ datos: null, cargando: true, error: null, desdeCache: false })

  const recargar = useCallback(async () => {
    if (!ruta) return
    try {
      const r = await leer(ruta)
      setEstado({ datos: r.datos, cargando: false, error: null, desdeCache: r.desdeCache, en: r.en })
    } catch (e) {
      setEstado(s => ({ ...s, cargando: false, error: e.message }))
    }
  }, [ruta])

  useEffect(() => {
    if (!ruta) { setEstado(s => ({ ...s, cargando: false })); return }
    let vivo = true
    // Primero lo guardado (pinta al instante), luego lo del servidor.
    get(ruta, cacheStore).then(g => {
      if (vivo && g) setEstado(s => (s.datos ? s : { datos: g.datos, cargando: true, error: null, desdeCache: true, en: g.en }))
    }).catch(() => {})
    recargar()
    const alSincronizar = () => recargar()
    window.addEventListener('cola-enviada', alSincronizar)
    return () => { vivo = false; window.removeEventListener('cola-enviada', alSincronizar) }
  }, [ruta, recargar])

  return { ...estado, recargar }
}

// Descarga lo esencial para trabajar sin señal (se llama al entrar).
export async function precargar(rutas) {
  await Promise.allSettled(rutas.map(leer))
}

// ---------- escrituras con cola ----------
let pendientesCache = []
const oyentes = new Set()
const avisar = () => oyentes.forEach(f => f())

async function refrescarPendientes() {
  const lista = await entries(colaStore).catch(() => [])
  pendientesCache = lista.map(([, v]) => v).sort((a, b) => a.creado - b.creado)
  avisar()
}

export function usePendientes() {
  return useSyncExternalStore(
    f => { oyentes.add(f); return () => oyentes.delete(f) },
    () => pendientesCache
  )
}

export async function escribir(ruta, cuerpo, { metodo = 'POST', descripcion } = {}) {
  const conId = { ...cuerpo, client_uuid: cuerpo.client_uuid || uuid() }
  try {
    // Lo que quedó en cola va primero: si no, un cambio viejo llegaría después
    // y pisaría este.
    if (await hayEnCola()) {
      await sincronizar()
      if (await hayEnCola()) throw new ErrorRed('Sin conexión')
    }
    const datos = await pedir(metodo, ruta, conId)
    return { datos, pendiente: false }
  } catch (e) {
    if (!(e instanceof ErrorRed)) throw e
    const item = { id: conId.client_uuid, ruta, metodo, cuerpo: conId, descripcion, creado: Date.now() }
    await set(item.id, item, colaStore)
    await refrescarPendientes()
    return { datos: conId, pendiente: true }
  }
}

const hayEnCola = async () => (await entries(colaStore)).some(([, v]) => !v.error)

let sincronizando = null
export function sincronizar() {
  if (!sesion.token()) return Promise.resolve()
  return (sincronizando ||= enviarCola().finally(() => { sincronizando = null }))
}
async function enviarCola() {
  let enviados = 0
  try {
    const lista = (await entries(colaStore)).map(([, v]) => v).sort((a, b) => a.creado - b.creado)
    for (const item of lista) {
      if (item.error) continue
      try {
        await pedir(item.metodo, item.ruta, item.cuerpo)
        await del(item.id, colaStore)
        enviados++
      } catch (e) {
        if (e instanceof ErrorRed) break // sigue sin señal: se reintenta luego
        // El servidor lo rechazó: queda marcado para que el usuario decida.
        await set(item.id, { ...item, error: e.message }, colaStore)
      }
    }
  } finally {
    await refrescarPendientes()
    if (enviados) window.dispatchEvent(new Event('cola-enviada'))
  }
}

export async function descartarPendiente(id) {
  await del(id, colaStore)
  await refrescarPendientes()
}

export async function reintentarPendiente(id) {
  const item = await get(id, colaStore)
  if (item) await set(id, { ...item, error: undefined }, colaStore)
  await sincronizar()
}

// ---------- estado de conexión ----------
export function useEnLinea() {
  return useSyncExternalStore(
    f => {
      window.addEventListener('online', f)
      window.addEventListener('offline', f)
      return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f) }
    },
    () => navigator.onLine
  )
}

refrescarPendientes()
window.addEventListener('online', sincronizar)
setInterval(sincronizar, 30000)
