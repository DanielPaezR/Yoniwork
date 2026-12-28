// Tutorial dentro de la app. Cada pantalla con botón "?" dice cuál es su
// paso en el tutorial de cada rol; si un rol no tiene ese paso, no sale el "?".
import { sesion } from './api'

// Cada rol ve su tutorial: Yoni el suyo (y puede abrir los otros), el
// encargado el de encargados y el mesero el de meseros.
export const rolTutorial = () => ({ admin: 'yoni', mesero: 'mesero' })[sesion.usuario()?.rol] || 'enc'

const PASOS = {
  inicio: { yoni: 'inicio' },
  estadisticas: { yoni: 'estadisticas' },
  agenda: { yoni: 'agenda' },
  caja: { yoni: 'caja-transferencias', enc: 'caja', mesero: 'm-caja' },
  cuenta: { yoni: 'toma', enc: 'toma', mesero: 'toma' },
  finanzas: { yoni: 'finanzas' },
  menu: { yoni: 'menu', enc: 'menu-opciones', mesero: 'agotados' },
  qr: { yoni: 'qr' },
  usuarios: { yoni: 'usuarios' },
  personal: { yoni: 'cronograma', enc: 'l-cronograma' },
  proveedores: { yoni: 'proveedores', enc: 'proveedores' },
  'pedido-proveedor': { yoni: 'sugerencia', enc: 'sugerencia' },
  conteo: { yoni: 'conteo', enc: 'conteo' },
  reservas: { yoni: 'reservas', enc: 'reservas', mesero: 'reservas' },
  barra: { yoni: 'pedidos', enc: 'pedidos', mesero: 'pedidos' },
  clientes: { yoni: 'clientes', enc: 'clientes' },
  midia: { yoni: 'midia', enc: 'midia', mesero: 'midia' },
  avisos: { yoni: 'avisos', enc: 'l-avisos' },
  mas: { yoni: 'mas', enc: 'l-mas', mesero: 'm-mas' },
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
