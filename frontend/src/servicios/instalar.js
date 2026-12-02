// Instalar la app en la pantalla de inicio.
// - Android / Chrome: el navegador avisa con "beforeinstallprompt" y se puede
//   mostrar su ventana de instalar con un botón.
// - iPhone: Apple no deja hacerlo con un botón; hay que explicar los pasos
//   (Compartir → Agregar a inicio). En iPhone, además, las notificaciones
//   solo funcionan con la app instalada.
import { useEffect, useState } from 'react'

let aviso = null // el evento guardado para mostrarlo cuando la persona toque "Instalar"
const oyentes = new Set()
const avisar = () => oyentes.forEach(f => f())

// Se registra apenas carga la página (main.jsx), antes de que React pinte.
export function escucharInstalacion() {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); aviso = e; avisar() })
  window.addEventListener('appinstalled', () => { aviso = null; avisar() })
}

const ua = () => navigator.userAgent || ''
export const esIOS = () => /iphone|ipad|ipod/i.test(ua()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const esAndroid = () => /android/i.test(ua())
export const instalada = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
// Navegadores dentro de otras apps (WhatsApp, Instagram, Facebook): no permiten instalar.
const dentroDeOtraApp = () => /FBAN|FBAV|Instagram|Line\/|WhatsApp|GSA\//i.test(ua())

// 'instalada' | 'boton' (Android/Chrome con ventana propia) | 'ios-safari' |
// 'ios-otro' (Chrome/Firefox en iPhone) | 'otra-app' | 'android-menu' | 'no'
export function formaDeInstalar() {
  if (instalada()) return 'instalada'
  if (aviso) return 'boton'
  if (dentroDeOtraApp()) return 'otra-app'
  if (esIOS()) return /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua()) ? 'ios-otro' : 'ios-safari'
  if (esAndroid()) return 'android-menu'
  return 'no'
}

export async function instalar() {
  if (!aviso) return false
  aviso.prompt()
  const { outcome } = await aviso.userChoice
  aviso = null
  avisar()
  return outcome === 'accepted'
}

export function useFormaDeInstalar() {
  const [forma, setForma] = useState(formaDeInstalar)
  useEffect(() => {
    const f = () => setForma(formaDeInstalar())
    oyentes.add(f)
    const mq = window.matchMedia?.('(display-mode: standalone)')
    mq?.addEventListener?.('change', f)
    return () => { oyentes.delete(f); mq?.removeEventListener?.('change', f) }
  }, [])
  return forma
}

// "Ahora no" la esconde 3 días.
const CLAVE = 'instalar_ahora_no'
export function ocultaPorAhora() {
  try { return Date.now() - Number(localStorage.getItem(CLAVE) || 0) < 3 * 86400000 } catch { return false }
}
export function ahoraNo() { try { localStorage.setItem(CLAVE, String(Date.now())) } catch {} }
