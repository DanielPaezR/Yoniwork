// Notificaciones al celular (Web Push). El permiso se pide solo cuando la
// persona toca "Activar"; después el celular queda registrado en el servidor
// a nombre de quien inició sesión.
import { pedir } from './api'

const deBase64Url = b64 => {
  const relleno = '='.repeat((4 - (b64.length % 4)) % 4)
  const bin = atob((b64 + relleno).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, c => c.charCodeAt(0))
}

export const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const instalada = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true

// 'ok' | 'ios-instalar' (en iPhone solo funciona con la app en la pantalla de inicio) | 'no'
export function soporte() {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok'
  if (esIOS() && !instalada()) return 'ios-instalar'
  return 'no'
}

export const permiso = () => ('Notification' in window ? Notification.permission : 'denied')

async function registro() {
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, no) => setTimeout(() => no(new Error('La app todavía se está instalando. Intenta en un momento.')), 8000)),
  ])
  return reg
}

function nombreDispositivo() {
  const ua = navigator.userAgent
  const sistema = /android/i.test(ua) ? 'Android' : esIOS() ? 'iPhone' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'Mac' : 'Otro'
  return `${sistema}${instalada() ? ' · app' : ' · navegador'}`
}

async function enviarSuscripcion(sub) {
  await pedir('POST', '/push/suscribir', { ...sub.toJSON(), dispositivo: nombreDispositivo() })
}

// ¿Este celular está recibiendo? (tiene permiso y suscripción)
export async function activasEnEsteCelular() {
  if (soporte() !== 'ok' || permiso() !== 'granted') return false
  try {
    // getRegistration responde al instante (ready espera a que se instale).
    const reg = await navigator.serviceWorker.getRegistration()
    return Boolean(reg && await reg.pushManager.getSubscription())
  } catch { return false }
}

export async function activar() {
  if (soporte() === 'ios-instalar') throw new Error('En iPhone primero instala la app: Compartir → "Agregar a inicio", y ábrela desde ahí.')
  if (soporte() !== 'ok') throw new Error('Este navegador no permite notificaciones. Usa Chrome en Android o Safari en iPhone.')
  const p = await Notification.requestPermission()
  if (p !== 'granted') throw new Error('No diste permiso. Para activarlas, ve a los ajustes del navegador → Notificaciones → permitir para esta app.')
  const reg = await registro()
  const { clave } = await pedir('GET', '/push/clave')
  let sub = await reg.pushManager.getSubscription()
  // Si la llave del servidor cambió, se vuelve a suscribir.
  if (sub && sub.options?.applicationServerKey) {
    const actual = new Uint8Array(sub.options.applicationServerKey)
    const nueva = deBase64Url(clave)
    if (actual.length !== nueva.length || actual.some((b, i) => b !== nueva[i])) { await sub.unsubscribe(); sub = null }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deBase64Url(clave) })
  await enviarSuscripcion(sub)
}

export async function desactivar() {
  try {
    const sub = await (await registro()).pushManager.getSubscription()
    if (sub) {
      await pedir('POST', '/push/quitar', { endpoint: sub.endpoint }).catch(() => {})
      await sub.unsubscribe()
    }
  } catch {}
}

// Al entrar: si este celular ya tenía las notificaciones, se registran a
// nombre de quien inició sesión (por si cambió el usuario o la suscripción).
export async function refrescar() {
  try {
    if (!(await activasEnEsteCelular())) return
    await enviarSuscripcion(await (await registro()).pushManager.getSubscription())
  } catch {}
}

export const probar = () => pedir('POST', '/push/probar')
