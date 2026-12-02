// Capturas nuevas del tutorial (instalar, fotos de platos, cliente y Laura).
// Se suman a doc/pines.json sin rehacer las demás.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const S = process.argv[2], URL = 'http://localhost:5055';
const salida = JSON.parse(fs.readFileSync(S + '/doc/pines.json', 'utf8'));
const faltan = [];
const solo = process.argv[3] ? process.argv[3].split(',') : null;
(async () => {
  const b = await chromium.launch();
  const ctx = async (extra = {}) => b.newContext({ ...devices['Pixel 7'], ...extra });
  async function foto(p, id, pines = [], { scroll } = {}) {
    if (scroll === 'arriba') await p.evaluate(() => window.scrollTo(0, 0));
    else if (scroll) await p.locator(scroll).first().evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90));
    await p.waitForTimeout(700);
    const vp = p.viewportSize(); const lista = [];
    for (const sel of pines) {
      const caja = await p.locator(sel).first().boundingBox().catch(() => null);
      if (!caja || caja.y + caja.height < 0 || caja.y > vp.height) { faltan.push(`${id}: ${sel}`); lista.push(null); continue; }
      lista.push({ x: +(100 * (caja.x + caja.width / 2) / vp.width).toFixed(1), y: +(100 * (caja.y + caja.height / 2) / vp.height).toFixed(1),
        w: +(100 * caja.width / vp.width).toFixed(1), h: +(100 * caja.height / vp.height).toFixed(1) });
    }
    await p.screenshot({ path: `${S}/doc/raw/${id}.png` });
    salida[id] = lista; console.log('✓', id);
  }
  async function entrar(u, c, extra) {
    const cx = await ctx(extra);
    // El navegador de pruebas siempre dice "bloqueadas"; en un celular real arranca en "preguntar".
    await cx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} });
    const p = await cx.newPage();
    await p.goto(URL + '/'); await p.waitForTimeout(800);
    await p.fill('input[autocomplete=username]', u); await p.fill('input[type=password]', c);
    await p.click('form button:has-text("Entrar")'); await p.waitForTimeout(1500);
    return p;
  }

  // Login con la sugerencia de instalar (Android) y los pasos en iPhone.
  const a = await (await ctx()).newPage(); await a.goto(URL + '/'); await a.waitForTimeout(900);
  await foto(a, 'login', ['input[autocomplete=username]', 'form button:has-text("Entrar")', '.sugerencia-instalar']);
  const ios = devices['iPhone 13'].userAgent;
  const i = await (await ctx({ userAgent: ios })).newPage(); await i.goto(URL + '/'); await i.waitForTimeout(900);
  await i.click('.sugerencia-instalar .boton'); await i.waitForTimeout(400);
  await foto(i, 'instalar', ['.pasos-instalar li >> nth=0 >> .tecla', '.pasos-instalar li >> nth=1 >> .tecla', '.pasos-instalar li >> nth=2 >> .num', '.pasos-instalar li >> nth=3 >> .num']);

  // Yoni: menú con fotos
  const y = await entrar('yoni', 'secreto123');
  await y.evaluate(() => localStorage.setItem('instalar_ahora_no', String(Date.now())));
  await y.goto(URL + '/menu'); await y.waitForTimeout(1500);
  await foto(y, 'menu', ['.segmentos', 'text=Códigos QR', 'text=Calentado paisa >> nth=0', 'text=Agregar plato >> nth=0']);
  await y.click('text=Bandeja paisa'); await y.waitForTimeout(600);
  await foto(y, 'menu-foto', ['.foto-plato img', '.foto-acciones >> text=Cambiar', '.foto-acciones >> text=Quitar', '.hoja input[placeholder^="Descripción"]']);

  // Cliente en la mesa V3
  const tok = fs.readFileSync(S + '/tokv3.txt', 'utf8').trim();
  const c = await (await ctx()).newPage();
  await c.goto(`${URL}/m/${tok}`); await c.waitForSelector('.carta-item'); await c.waitForTimeout(800);
  await foto(c, 'carta', ['.publico-evento', '.publico-cuenta', '.publico-categorias', '.carta-agregar >> nth=0']);
  await c.locator('.carta-item', { hasText: 'Mojito' }).locator('.carta-foto').click(); await c.waitForTimeout(500);
  await foto(c, 'carta-foto', ['.foto-grande img', '.foto-grande .carta-precio', '.foto-grande .boton.primario']);
  await c.keyboard.press('Escape'); await c.locator('.hoja-fondo').click({ position: { x: 10, y: 10 } }).catch(() => {});
  await foto(c, 'carta-abajo', ['.carta-foto >> nth=-1', 'text=Llamar al mesero', 'text=Pedir la cuenta'], { scroll: '.publico-llamar' });

  // Laura (encargada de La Estación)
  const l = await entrar('laura', 'estacion1');
  await l.evaluate(() => localStorage.setItem('instalar_ahora_no', '0'));
  await l.goto(URL + '/caja'); await l.waitForTimeout(1500);
  await foto(l, 'l-caja-instalar', ['.sugerencia-instalar', '.sugerencia-instalar .boton']);
  await l.evaluate(() => localStorage.setItem('instalar_ahora_no', String(Date.now())));
  await l.goto(URL + '/avisos'); await l.waitForTimeout(1500);
  await foto(l, 'l-avisos', ['.aviso-fila >> nth=0', '.aviso-fila >> nth=1', 'text=Notificaciones en este celular']);
  await l.goto(URL + '/mas'); await l.waitForTimeout(900);
  await foto(l, 'l-mas', ['text=Personal >> nth=0', 'text=Avisos y notificaciones', 'text=Proveedores >> nth=0', 'text=Cerrar sesión']);
  await l.goto(URL + '/personal'); await l.waitForTimeout(1800);
  await foto(l, 'l-cronograma', ['.segmentos', 'text=Mantén presionado >> nth=0', 'button[aria-label=Siguiente]']);
  await l.click('.segmentos >> text=Pagos'); await l.waitForTimeout(1500);
  await foto(l, 'l-pagos', ['.tarjeta >> nth=0', '.tarjeta >> nth=1']);

  fs.writeFileSync(S + '/doc/pines.json', JSON.stringify(salida, null, 1));
  console.log('FALTAN:\n' + faltan.join('\n'));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
