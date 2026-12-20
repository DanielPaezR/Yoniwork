// Las fotos del celular pesan varios MB. Antes de subirlas se achican a un
// JPEG de máximo 900 px por lado (unos 80-150 KB), que se ve bien en el menú
// y carga rápido aunque el cliente tenga mala señal.
// conTransparencia: un PNG (logo con fondo transparente) se deja en PNG.
export async function achicarFoto(archivo, lado = 900, calidad = 0.8, conTransparencia = false) {
  if (!archivo.type.startsWith('image/')) throw new Error('Eso no es una foto')
  const img = await cargar(archivo)
  const escala = Math.min(1, lado / Math.max(img.width, img.height))
  const ancho = Math.round(img.width * escala), alto = Math.round(img.height * escala)
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho; lienzo.height = alto
  const ctx = lienzo.getContext('2d')
  const png = conTransparencia && archivo.type === 'image/png'
  if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ancho, alto) } // PNG transparente → fondo blanco
  ctx.drawImage(img, 0, 0, ancho, alto)
  img.close?.()
  return png ? lienzo.toDataURL('image/png') : lienzo.toDataURL('image/jpeg', calidad)
}

async function cargar(archivo) {
  // createImageBitmap respeta la rotación de la foto (EXIF) en los navegadores nuevos.
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(archivo, { imageOrientation: 'from-image' }) } catch {}
  }
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(archivo)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); ok(img) }
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('No se pudo leer la foto. Prueba con otra.')) }
    img.src = url
  })
}
