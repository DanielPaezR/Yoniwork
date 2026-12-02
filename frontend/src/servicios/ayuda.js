// Tutorial dentro de la app. Cada pantalla con botón "?" dice cuál es su
// paso en el tutorial de cada rol; si un rol no tiene ese paso, no sale el "?".
import { sesion } from './api'

export const rolTutorial = () => (sesion.usuario()?.rol === 'admin' ? 'yoni' : 'enc')

const PASOS = {
  inicio: { yoni: 'inicio' },
  agenda: { yoni: 'agenda' },
  caja: { yoni: 'caja-yoni', enc: 'caja' },
  cuenta: { yoni: 'cuenta', enc: 'cuenta' },
  finanzas: { yoni: 'finanzas' },
  menu: { yoni: 'menu' },
  qr: { yoni: 'qr' },
  usuarios: { yoni: 'usuarios' },
  personal: { yoni: 'cronograma', enc: 'l-cronograma' },
  proveedores: { yoni: 'proveedores', enc: 'proveedores' },
  'pedido-proveedor': { yoni: 'sugerencia', enc: 'sugerencia' },
  conteo: { yoni: 'conteo', enc: 'conteo' },
  reservas: { yoni: 'reservas', enc: 'reservas' },
  barra: { yoni: 'pedidos', enc: 'pedidos' },
  avisos: { yoni: 'avisos', enc: 'l-avisos' },
  mas: { yoni: 'mas', enc: 'l-mas' },
}
export const pasoDe = pantalla => PASOS[pantalla]?.[rolTutorial()] || null

// Pesa 2-3 MB (trae las capturas), así que no va con la app: se baja la
// primera vez que se abre y queda guardado para verlo sin señal.
const CAJA = 'yoniwork-ayuda'
export async function cargarTutorial(rol) {
  const url = `/api/ayuda/${rol}`
  try {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${sesion.token()}` }, cache: 'no-cache' })
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se pudo abrir el tutorial')
    const html = await r.text()
    try { await (await caches.open(CAJA)).put(url, new Response(html, { headers: { 'Content-Type': 'text/html' } })) } catch {}
    return html
  } catch (e) {
    try { const g = await (await caches.open(CAJA)).match(url); if (g) return await g.text() } catch {}
    throw navigator.onLine ? e : new Error('Sin señal. Ábrelo una vez con internet y después queda guardado en el celular.')
  }
}
