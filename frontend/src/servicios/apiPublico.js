// Cliente pequeño para la zona de juegos (páginas públicas, sin sesión).
// Imita lo que usaban los juegos del ERP: get/post devuelven { data } y los
// errores traen .response = { status, data }.
async function llamar(metodo, ruta, cuerpo, params) {
  const q = params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v != null)).toString() : ''
  const r = await fetch('/api/publico' + ruta + q, {
    method: metodo,
    headers: cuerpo ? { 'Content-Type': 'application/json' } : undefined,
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) {
    const e = new Error(data.error || 'No se pudo conectar')
    e.response = { status: r.status, data }
    throw e
  }
  return { data }
}

const apiPublico = {
  get: (ruta, opciones) => llamar('GET', ruta, null, opciones?.params),
  post: (ruta, cuerpo) => llamar('POST', ruta, cuerpo || {}),
}
export default apiPublico
