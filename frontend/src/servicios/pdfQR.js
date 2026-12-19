// Arma un PDF (hojas A4) con los códigos QR para mandar a imprimir, sin
// librerías: cada hoja se dibuja en un canvas y va al PDF como imagen JPEG.
import QRCode from 'qrcode'

const ANCHO = 1240, ALTO = 1754 // A4 a 150 puntos por pulgada
const AZUL = '#17324a'

function texto(ctx, t, x, y, { tam = 28, peso = '600', color = AZUL, max = 0 } = {}) {
  ctx.fillStyle = color
  ctx.font = `${peso} ${tam}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let s = t
  if (max) while (s.length > 3 && ctx.measureText(s).width > max) s = s.slice(0, -2)
  if (s !== t) s = s.slice(0, -1) + '…'
  ctx.fillText(s, x, y)
}

async function qrCanvas(url, lado) {
  const c = document.createElement('canvas')
  await QRCode.toCanvas(c, url, { width: lado, margin: 1, color: { dark: AZUL, light: '#ffffff' }, errorCorrectionLevel: 'M' })
  return c
}

function hoja() {
  const c = document.createElement('canvas')
  c.width = ANCHO; c.height = ALTO
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, ANCHO, ALTO)
  return [c, ctx]
}

// Tarjeta recortable: negocio, QR, título (mesa) y una línea de ayuda.
async function tarjeta(ctx, x, y, w, h, { negocio, titulo, ayuda, url }) {
  ctx.setLineDash([10, 8]); ctx.strokeStyle = '#9aa8b4'; ctx.lineWidth = 2
  ctx.strokeRect(x, y, w, h); ctx.setLineDash([])
  const lado = Math.min(w - 60, h - 150)
  texto(ctx, negocio, x + w / 2, y + 34, { tam: 22, peso: '500', color: '#5b6f80', max: w - 30 })
  ctx.drawImage(await qrCanvas(url, lado), x + (w - lado) / 2, y + 58, lado, lado)
  texto(ctx, titulo, x + w / 2, y + 58 + lado + 38, { tam: 34, peso: '800', max: w - 30 })
  texto(ctx, ayuda, x + w / 2, y + 58 + lado + 76, { tam: 20, peso: '500', color: '#5b6f80', max: w - 30 })
}

// tarjetas = [{ negocio, titulo, ayuda, url }]. Van 6 por hoja (2 × 3).
export async function hojasDeTarjetas(tarjetas) {
  const hojas = []
  const cols = 2, filas = 3, margen = 70, sep = 40
  const w = (ANCHO - margen * 2 - sep * (cols - 1)) / cols
  const h = (ALTO - margen * 2 - sep * (filas - 1)) / filas
  for (let i = 0; i < tarjetas.length; i += cols * filas) {
    const [c, ctx] = hoja()
    const grupo = tarjetas.slice(i, i + cols * filas)
    for (const [k, t] of grupo.entries()) {
      await tarjeta(ctx, margen + (k % cols) * (w + sep), margen + Math.floor(k / cols) * (h + sep), w, h, t)
    }
    hojas.push(c)
  }
  return hojas
}

// Un afiche grande con un solo QR (la carta del local).
export async function hojaAfiche({ negocio, titulo, ayuda, url }) {
  const [c, ctx] = hoja()
  texto(ctx, negocio, ANCHO / 2, 190, { tam: 80, peso: '800', max: ANCHO - 120 })
  texto(ctx, titulo, ANCHO / 2, 300, { tam: 46, peso: '600', color: '#3f5a70', max: ANCHO - 120 })
  const lado = 880
  ctx.drawImage(await qrCanvas(url, lado), (ANCHO - lado) / 2, 400, lado, lado)
  texto(ctx, ayuda, ANCHO / 2, 1380, { tam: 38, peso: '500', color: '#3f5a70', max: ANCHO - 120 })
  texto(ctx, url.replace(/^https?:\/\//, ''), ANCHO / 2, 1460, { tam: 26, peso: '500', color: '#7b8c99', max: ANCHO - 120 })
  return c
}

const jpeg = c => new Promise((ok, no) => c.toBlob(b => (b ? b.arrayBuffer().then(x => ok(new Uint8Array(x))) : no(new Error('No se pudo armar la hoja'))), 'image/jpeg', 0.92))

// Canvases → PDF (cada canvas ocupa una hoja A4 completa).
export async function pdfDeHojas(canvases) {
  const enc = new TextEncoder()
  const partes = []
  let largo = 0
  const offsets = []
  const poner = p => { const b = typeof p === 'string' ? enc.encode(p) : p; partes.push(b); largo += b.length }
  const obj = (n, cuerpo) => { offsets[n] = largo; poner(`${n} 0 obj\n`); for (const p of [].concat(cuerpo)) poner(p); poner('\nendobj\n') }

  const W = 595.28, H = 841.89
  const n = canvases.length
  // 1: catálogo, 2: páginas; por hoja: página (3+3i), contenido (4+3i), imagen (5+3i)
  poner('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${canvases.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] >>`)
  for (const [i, c] of canvases.entries()) {
    const pag = 3 + 3 * i, cont = pag + 1, img = pag + 2
    obj(pag, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im${i} ${img} 0 R >> >> /Contents ${cont} 0 R >>`)
    const dibujo = `q ${W} 0 0 ${H} 0 0 cm /Im${i} Do Q`
    obj(cont, [`<< /Length ${dibujo.length} >>\nstream\n`, dibujo, '\nendstream'])
    const datos = await jpeg(c)
    obj(img, [`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${datos.length} >>\nstream\n`, datos, '\nendstream'])
  }
  const total = 3 + 3 * n
  const inicioXref = largo
  poner(`xref\n0 ${total}\n0000000000 65535 f \n`)
  for (let k = 1; k < total; k++) poner(`${String(offsets[k]).padStart(10, '0')} 00000 n \n`)
  poner(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`)
  return new Blob(partes, { type: 'application/pdf' })
}

export function descargar(blob, nombre) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 4000)
}
