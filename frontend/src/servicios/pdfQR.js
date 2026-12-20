// Arma un PDF (hojas A4) con los códigos QR para mandar a imprimir, sin
// librerías: cada hoja se dibuja en un canvas y va al PDF como imagen JPEG.
import QRCode from 'qrcode'

const ANCHO = 1240, ALTO = 1754 // A4 a 150 puntos por pulgada
const AZUL = '#17324a'
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
const SERIF = 'Georgia, "Times New Roman", "Noto Serif", serif'

// Tema del QR según el negocio: la discoteca con neón y el restaurante (y
// cualquier otro) con madera y matas, como su plano.
export const temaDe = negocio => (negocio?.tipo === 'discoteca' ? 'disco' : 'restaurante')

function texto(ctx, t, x, y, { tam = 28, peso = '600', color = AZUL, max = 0, fuente = SANS, brillo = null, espacio = 0 } = {}) {
  ctx.save()
  ctx.fillStyle = color
  ctx.font = `${peso} ${tam}px ${fuente}`
  if ('letterSpacing' in ctx && espacio) ctx.letterSpacing = `${espacio}px`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (brillo) { ctx.shadowColor = brillo; ctx.shadowBlur = tam * 0.5 }
  let s = t
  // Si no cabe, primero se achica la letra (hasta un 60 %) y solo después se corta.
  for (let f = tam; max && f > tam * 0.6 && ctx.measureText(s).width > max; f *= 0.94) ctx.font = `${peso} ${f}px ${fuente}`
  if (max) while (s.length > 3 && ctx.measureText(s).width > max) s = s.slice(0, -2)
  if (s !== t) s = s.slice(0, -1) + '…'
  ctx.fillText(s, x, y)
  ctx.restore()
}

// Texto de ayuda en máximo dos líneas.
function parrafo(ctx, t, x, y, opciones) {
  ctx.font = `${opciones.peso || '500'} ${opciones.tam}px ${opciones.fuente || SANS}`
  if (ctx.measureText(t).width <= opciones.max) return texto(ctx, t, x, y, opciones)
  const palabras = t.split(' ')
  // Se parte donde las dos líneas queden más parejas.
  let corte = 1, mejor = Infinity
  for (let i = 1; i < palabras.length; i++) {
    const d = Math.abs(ctx.measureText(palabras.slice(0, i).join(' ')).width - ctx.measureText(palabras.slice(i).join(' ')).width)
    if (d < mejor) { mejor = d; corte = i }
  }
  const sep = opciones.tam * 0.62
  texto(ctx, palabras.slice(0, corte).join(' '), x, y - sep, opciones)
  texto(ctx, palabras.slice(corte).join(' '), x, y + sep, opciones)
}

function redondo(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}

async function qrCanvas(url, lado, oscuro = AZUL) {
  const c = document.createElement('canvas')
  await QRCode.toCanvas(c, url, { width: Math.round(lado), margin: 0, color: { dark: oscuro, light: '#ffffff' }, errorCorrectionLevel: 'M' })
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

// Una ramita de hojas (adorno del restaurante).
function ramita(ctx, x, y, largo, angulo, color) {
  ctx.save()
  ctx.translate(x, y); ctx.rotate(angulo)
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = largo * 0.035; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(largo * 0.5, -largo * 0.08, largo, 0); ctx.stroke()
  for (let i = 1; i <= 4; i++) {
    const px = largo * i / 5, py = -largo * 0.03, l = largo * (0.3 - i * 0.03)
    for (const lado of [-1, 1]) {
      ctx.save(); ctx.translate(px, py); ctx.rotate(lado * 0.75 - 0.25)
      ctx.beginPath(); ctx.moveTo(0, 0)
      ctx.quadraticCurveTo(l * 0.5, -l * 0.32, l, 0); ctx.quadraticCurveTo(l * 0.5, l * 0.32, 0, 0)
      ctx.fill(); ctx.restore()
    }
  }
  ctx.beginPath(); ctx.ellipse(largo + largo * 0.1, -largo * 0.01, largo * 0.13, largo * 0.06, 0, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}

async function tarjetaRestaurante(ctx, x, y, w, h, { negocio, titulo, ayuda, url }) {
  const k = w / 530
  // Fondo crema con doble marco de madera.
  redondo(ctx, x, y, w, h, 26 * k); ctx.fillStyle = '#fbf4e8'; ctx.fill()
  ctx.lineWidth = 6 * k; ctx.strokeStyle = '#8a5d36'; ctx.stroke()
  redondo(ctx, x + 14 * k, y + 14 * k, w - 28 * k, h - 28 * k, 16 * k); ctx.lineWidth = 2 * k; ctx.strokeStyle = '#c79a66'; ctx.stroke()
  // Franja de madera con el nombre.
  const fx = x + 14 * k, fy = y + 14 * k, fw = w - 28 * k, fh = 108 * k
  ctx.save(); redondo(ctx, fx, fy, fw, fh, 16 * k); ctx.clip()
  const g = ctx.createLinearGradient(0, fy, 0, fy + fh); g.addColorStop(0, '#a87447'); g.addColorStop(1, '#7a5230')
  ctx.fillStyle = g; ctx.fillRect(fx, fy, fw, fh)
  ctx.globalAlpha = 0.12; ctx.fillStyle = '#3b2414'
  for (let i = 0; i < 7; i++) ctx.fillRect(fx, fy + (8 + i * 15) * k, fw, 2 * k)
  ctx.restore()
  texto(ctx, negocio, x + w / 2, fy + fh / 2 + 2 * k, { tam: 46 * k, peso: '700', color: '#fff6e6', max: fw - 50 * k, fuente: SERIF })
  // Hojitas a los lados de la franja.
  ramita(ctx, x + 26 * k, fy + fh + 30 * k, 70 * k, 0.15, '#5e8c4a')
  ramita(ctx, x + w - 26 * k, fy + fh + 30 * k, 70 * k, Math.PI - 0.15, '#5e8c4a')
  texto(ctx, '· Bienvenidos ·', x + w / 2, fy + fh + 34 * k, { tam: 22 * k, peso: '600', color: '#a4462e', fuente: SERIF, espacio: 2 * k })
  // QR en un recuadro blanco.
  const lado = Math.min(w - 150 * k, h - 400 * k)
  const qy = fy + fh + 70 * k, qx = x + (w - lado) / 2, pad = 22 * k
  ctx.save(); ctx.shadowColor = 'rgba(110,70,30,.25)'; ctx.shadowBlur = 16 * k; ctx.shadowOffsetY = 4 * k
  redondo(ctx, qx - pad, qy - pad, lado + 2 * pad, lado + 2 * pad, 18 * k); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore()
  redondo(ctx, qx - pad, qy - pad, lado + 2 * pad, lado + 2 * pad, 18 * k); ctx.lineWidth = 2 * k; ctx.strokeStyle = '#e4cfae'; ctx.stroke()
  ctx.drawImage(await qrCanvas(url, lado, '#3b2414'), qx, qy, lado, lado)
  // Mesa y ayuda.
  const ty = qy + lado + pad + 58 * k
  texto(ctx, titulo, x + w / 2, ty, { tam: 60 * k, peso: '700', color: '#a4462e', max: w - 60 * k, fuente: SERIF })
  ctx.fillStyle = '#c79a66'; ctx.fillRect(x + w / 2 - 50 * k, ty + 42 * k, 100 * k, 3 * k)
  parrafo(ctx, ayuda, x + w / 2, ty + 88 * k, { tam: 24 * k, peso: '500', color: '#6b4a2b', max: w - 90 * k })
}

async function tarjetaDisco(ctx, x, y, w, h, { negocio, titulo, ayuda, url }) {
  const k = w / 530
  // Fondo oscuro con luces de colores.
  ctx.save(); redondo(ctx, x, y, w, h, 28 * k); ctx.clip()
  ctx.fillStyle = '#120c1c'; ctx.fillRect(x, y, w, h)
  for (const [cx, cy, r, color] of [[0.15, 0.12, 0.7, 'rgba(214,70,255,.45)'], [0.95, 0.55, 0.65, 'rgba(40,200,255,.35)'], [0.2, 0.95, 0.6, 'rgba(255,80,150,.35)']]) {
    const g = ctx.createRadialGradient(x + cx * w, y + cy * h, 0, x + cx * w, y + cy * h, r * w)
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h)
  }
  // Puntos de luz (siempre los mismos).
  let semilla = 7
  const azar = () => ((semilla = (semilla * 9301 + 49297) % 233280) / 233280)
  for (let i = 0; i < 40; i++) {
    ctx.globalAlpha = 0.25 + azar() * 0.5
    ctx.fillStyle = ['#ff5fd2', '#5fe3ff', '#ffe66d', '#ffffff'][i % 4]
    ctx.beginPath(); ctx.arc(x + azar() * w, y + azar() * h, (1 + azar() * 2.5) * k, 0, Math.PI * 2); ctx.fill()
  }
  ctx.restore()
  // Marco de neón.
  const borde = ctx.createLinearGradient(x, y, x + w, y + h); borde.addColorStop(0, '#ff3fd0'); borde.addColorStop(1, '#2fd8ff')
  ctx.save(); ctx.shadowColor = '#ff3fd0'; ctx.shadowBlur = 18 * k
  redondo(ctx, x + 12 * k, y + 12 * k, w - 24 * k, h - 24 * k, 20 * k); ctx.lineWidth = 5 * k; ctx.strokeStyle = borde; ctx.stroke()
  ctx.restore()
  // Nombre en neón.
  texto(ctx, negocio.toUpperCase(), x + w / 2, y + 78 * k, { tam: 50 * k, peso: '900', color: '#ffffff', max: w - 70 * k, brillo: '#ff3fd0', espacio: 4 * k })
  texto(ctx, '★  BAR · DISCOTECA  ★', x + w / 2, y + 126 * k, { tam: 18 * k, peso: '700', color: '#5fe3ff', espacio: 3 * k })
  // QR en blanco con resplandor.
  const lado = Math.min(w - 150 * k, h - 400 * k)
  const qy = y + 172 * k, qx = x + (w - lado) / 2, pad = 20 * k
  ctx.save(); ctx.shadowColor = '#2fd8ff'; ctx.shadowBlur = 26 * k
  redondo(ctx, qx - pad, qy - pad, lado + 2 * pad, lado + 2 * pad, 18 * k); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore()
  ctx.drawImage(await qrCanvas(url, lado, '#1a1026'), qx, qy, lado, lado)
  // Mesa y ayuda.
  const ty = qy + lado + pad + 60 * k
  const g = ctx.createLinearGradient(x + w * 0.25, 0, x + w * 0.75, 0); g.addColorStop(0, '#5fe3ff'); g.addColorStop(1, '#ff5fd2')
  texto(ctx, titulo.toUpperCase(), x + w / 2, ty, { tam: 62 * k, peso: '900', color: g, max: w - 60 * k, brillo: 'rgba(95,227,255,.7)', espacio: 2 * k })
  parrafo(ctx, ayuda, x + w / 2, ty + 70 * k, { tam: 24 * k, peso: '600', color: '#d9ccf2', max: w - 90 * k })
}

// Tarjeta recortable con el diseño del negocio.
async function tarjeta(ctx, x, y, w, h, t) {
  if (t.tema === 'disco') await tarjetaDisco(ctx, x, y, w, h, t)
  else await tarjetaRestaurante(ctx, x, y, w, h, t)
}

// Una tarjeta sola, para mostrarla en pantalla igual a como sale impresa.
export async function imagenTarjeta(t, ancho = 530) {
  const c = document.createElement('canvas')
  c.width = ancho; c.height = Math.round(ancho * 787 / 530)
  await tarjeta(c.getContext('2d'), 0, 0, c.width, c.height, t)
  return c.toDataURL('image/png')
}

// tarjetas = [{ tema, negocio, titulo, ayuda, url }]. Van 4 por hoja (2 × 2),
// del tamaño de una tarjeta de mesa (unos 9 × 13 cm), con líneas para recortar.
export async function hojasDeTarjetas(tarjetas) {
  const hojas = []
  const cols = 2, filas = 2, margen = 70, sep = 40
  const w = (ANCHO - margen * 2 - sep * (cols - 1)) / cols
  const h = (ALTO - margen * 2 - sep * (filas - 1)) / filas
  for (let i = 0; i < tarjetas.length; i += cols * filas) {
    const [c, ctx] = hoja()
    const grupo = tarjetas.slice(i, i + cols * filas)
    for (const [n, t] of grupo.entries()) {
      const tx = margen + (n % cols) * (w + sep), ty = margen + Math.floor(n / cols) * (h + sep)
      ctx.setLineDash([10, 8]); ctx.strokeStyle = '#c4ccd3'; ctx.lineWidth = 1.5
      ctx.strokeRect(tx - 10, ty - 10, w + 20, h + 20); ctx.setLineDash([])
      await tarjeta(ctx, tx, ty, w, h, t)
    }
    hojas.push(c)
  }
  return hojas
}

// Un afiche grande con un solo QR (la carta del local): la misma tarjeta en grande.
export async function hojaAfiche(t) {
  const [c, ctx] = hoja()
  const w = ANCHO - 120, h = Math.min(ALTO - 120, w * 787 / 530)
  await tarjeta(ctx, 60, (ALTO - h) / 2, w, h, t)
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
