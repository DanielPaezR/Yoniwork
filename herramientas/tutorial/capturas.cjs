// Recorre la app y toma una captura por pantalla, con la posición (en %) de
// los elementos que el tutorial va a señalar.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const S = process.argv[2], URL = 'http://localhost:5055';
const salida = {};
const faltan = [];

(async () => {
  const b = await chromium.launch();
  const ctx = async () => b.newContext({ ...devices['Pixel 7'] });
  async function entrar(u, c) {
    const p = await (await ctx()).newPage();
    p.on('dialog', d => d.accept(d.type() === 'prompt' ? '2' : undefined));
    await p.goto(URL + '/');
    if (u === 'yoni') { await p.waitForTimeout(800); await foto(p, 'login', ['input[autocomplete=username]', 'button:has-text("Entrar")']); }
    await p.fill('input[autocomplete=username]', u); await p.fill('input[type=password]', c);
    await p.click('button:has-text("Entrar")'); await p.waitForTimeout(1500);
    return p;
  }
  async function foto(p, id, pines = [], { scroll } = {}) {
    if (scroll === 'arriba') await p.evaluate(() => window.scrollTo(0, 0));
    else if (scroll) await p.locator(scroll).first().evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90));
    await p.waitForTimeout(700);
    const vp = p.viewportSize();
    const lista = [];
    for (const sel of pines) {
      const l = p.locator(sel).first();
      const caja = await l.boundingBox().catch(() => null);
      if (!caja || caja.y + caja.height < 0 || caja.y > vp.height) { faltan.push(`${id}: ${sel}`); lista.push(null); continue; }
      lista.push({ x: +(100 * (caja.x + caja.width / 2) / vp.width).toFixed(1), y: +(100 * (caja.y + caja.height / 2) / vp.height).toFixed(1),
        w: +(100 * caja.width / vp.width).toFixed(1), h: +(100 * caja.height / vp.height).toFixed(1) });
    }
    await p.screenshot({ path: `${S}/doc/raw/${id}.png` });
    salida[id] = lista;
    console.log('✓', id);
  }

  // ---------- Yoni ----------
  const y = await entrar('yoni', 'secreto123');
  await p0(y);
  async function p0(p) {
    await p.waitForSelector('.resumen-negocio');
    await foto(p, 'inicio', ['.tarjeta.destacada', '.cabecera a[href="/avisos"]', 'text=Cuentas por recibir', '.lista-avisos', '.acciones-rapidas']);
    await foto(p, 'inicio-negocio', ['.resumen-negocio >> nth=0 >> .resumen-cabeza .etiqueta', '.resumen-negocio >> nth=0 >> .resumen-hoy', '.resumen-negocio >> nth=0 >> .resumen-semana', '.resumen-negocio >> nth=0 >> .barras', '.resumen-negocio >> nth=0 >> .resumen-cierre'], { scroll: '.resumen-negocio >> nth=0' });
    await foto(p, 'inicio-platos', ['.resumen-negocio >> nth=0 >> .resumen-platos', '.resumen-negocio >> nth=1 >> .resumen-cabeza', '.resumen-negocio >> nth=1 >> .resumen-noche'], { scroll: '.resumen-negocio >> nth=0 >> .resumen-platos' });
  }
  await y.click('.acciones-rapidas .egreso'); await y.waitForTimeout(500);
  await foto(y, 'movimiento', ['.hoja .segmentos', '.hoja input[inputmode=numeric] >> nth=0', '.hoja >> text=Efectivo', '.hoja >> text=El Mirador']);
  await y.keyboard.press('Escape'); await y.goto(URL + '/avisos'); await y.waitForSelector('.lista-avisos');
  await foto(y, 'avisos', ['.aviso-fila.nivel-rojo', '.aviso-fila.nivel-amarillo', '.aviso-fila.nivel-info', 'text=Notificaciones en este celular']);
  await y.goto(URL + '/finanzas'); await y.waitForTimeout(1200); await y.click('text=Mes pasado'); await y.waitForTimeout(1000);
  await foto(y, 'finanzas', ['text=Disponible >> nth=0', 'text=Mes pasado', 'text=La Estación >> nth=0', 'text=Entró >> nth=0', 'text=Por negocio']);
  await y.goto(URL + '/caja'); await y.waitForTimeout(1200);
  await y.locator('.chip', { hasText: 'El Mirador' }).click(); await y.waitForTimeout(800);
  await foto(y, 'caja-yoni', ['.chips.desplazable', 'text=Cuentas por recibir']);
  await y.locator('text=Sebastián').first().click(); await y.waitForTimeout(900);
  await foto(y, 'recibir', ['.hoja h2', 'text=Faltaron >> nth=0', '.hoja >> text=Faltaron 3 mil', '.hoja button.exito, .hoja button.primario']);
  await y.keyboard.press('Escape');

  await y.evaluate(() => localStorage.setItem('negocio_caja', 2));
  await y.goto(URL + '/reservas'); await y.waitForTimeout(1200);
  await y.locator('.chip', { hasText: 'La Estación' }).first().click().catch(() => {}); await y.waitForTimeout(1200);
  await foto(y, 'reservas', ['.tira-dias', '.evento', '.mesa.reservada >> nth=0', 'text=Mínimos >> nth=0', '.fab, button[aria-label*="Nueva"]']);
  await y.locator('.mesa.reservada').first().click().catch(() => {}); await y.waitForTimeout(900);
  await foto(y, 'reserva', ['.hoja h2', 'text=Anticipo >> nth=0', 'text=WhatsApp >> nth=0', 'text=Consumo mínimo >> nth=0']);
  await y.keyboard.press('Escape');
  await y.goto(URL + '/menu'); await y.waitForTimeout(1200);
  await foto(y, 'menu', ['.segmentos', 'text=Códigos QR', 'text=Calentado paisa >> nth=0', 'text=Agregar plato >> nth=0']);
  await y.click('.segmentos >> text=Mesas'); await y.waitForTimeout(1000);
  await foto(y, 'mesas', []);
  await y.goto(URL + '/menu/qr?negocio=2'); await y.waitForTimeout(1800);
  await foto(y, 'qr', ['input[type=checkbox]', 'img >> nth=1', 'text=Imprimir >> nth=0']);

  await y.evaluate(() => localStorage.setItem('negocio_caja', 1));
  await y.goto(URL + '/proveedores'); await y.waitForTimeout(1500);
  await foto(y, 'proveedores', ['.segmentos', 'text=Toca pedir >> nth=0', 'text=Hacer pedido >> nth=0', 'text=crédito >> nth=0']);
  await y.click('.segmentos >> text=Inventario'); await y.waitForTimeout(1200);
  await foto(y, 'insumos', ['text=Contar >> nth=0', '.tarjeta >> nth=1']);
  await y.click('.segmentos >> text=Pedidos'); await y.waitForTimeout(1200);
  await foto(y, 'pedidos-prov', ['.tarjeta >> nth=0']);
  await y.click('.segmentos >> text=Proveedores'); await y.waitForTimeout(1200);
  await y.locator('.tarjeta', { hasText: 'Carnes Don Pedro' }).locator('text=Hacer pedido').click(); await y.waitForTimeout(1500);
  await foto(y, 'sugerencia', ['.tarjeta >> nth=0 >> .contador', 'text=Alcanza >> nth=0', 'text=Último >> nth=0', 'text=WhatsApp']);
  await y.goto(URL + '/inventario/conteo'); await y.waitForTimeout(1500);
  await foto(y, 'conteo', ['input[placeholder="Buscar insumo"]', 'input[inputmode=decimal] >> nth=0']);

  await y.goto(URL + '/personal'); await y.waitForTimeout(1800);
  await foto(y, 'cronograma', ['.chips >> nth=0', 'text=Mantén presionado >> nth=0', 'text=/Ana 10a/ >> nth=0', 'button[aria-label=Siguiente]']);
  await y.click('text=Mes'); await y.waitForTimeout(1200);
  await foto(y, 'cronograma-mes', []);
  await y.click('text=Pagos'); await y.waitForTimeout(1500);
  await foto(y, 'pagos', ['text=Venció >> nth=0', 'text=Pagar $800 mil', 'text=Por pagar ya']);
  await y.click('text=Equipo'); await y.waitForTimeout(1200);
  await foto(y, 'equipo', []);
  await y.goto(URL + '/mas'); await y.waitForTimeout(800);
  await foto(y, 'mas', ['text=Menú y mesas', 'text=Avisos y notificaciones', 'text=Usuarios']);
  await y.goto(URL + '/usuarios'); await y.waitForTimeout(1000);
  await foto(y, 'usuarios', []);

  // ---------- Cliente en la mesa V3 ----------
  const tok = fs.readFileSync(S + '/tokv3.txt', 'utf8').trim();
  const c = await (await ctx()).newPage();
  await c.goto(`${URL}/m/${tok}`); await c.waitForSelector('.carta-item');
  await foto(c, 'carta', ['.publico-evento', '.publico-cuenta', '.publico-categorias', '.carta-agregar >> nth=0']);
  await c.locator('.carta-item', { hasText: 'Margarita' }).locator('.carta-agregar').click();
  await c.locator('.carta-item', { hasText: 'Corona' }).locator('.carta-agregar').click();
  await c.locator('.carta-item', { hasText: 'Corona' }).locator('button[aria-label=Más]').click();
  await c.click('.publico-carrito'); await c.fill('.carrito-linea >> nth=0 >> input', 'con poquito hielo');
  await foto(c, 'carrito', ['.carrito-linea >> nth=0 >> input', '.hoja button.exito']);
  await c.click('.hoja button.exito'); await c.waitForTimeout(1200);
  await c.click('text=Pedir la cuenta').catch(() => {});

  // ---------- Laura ----------
  const l = await entrar('laura', 'estacion1');
  await l.waitForSelector('.mesas');
  await foto(l, 'caja', ['.periodo', '.aviso-link', '.evento-hoy', '.mesas .mesa >> nth=2', 'text=Venta en barra', '.accion.cover']);
  await foto(l, 'caja-abajo', ['text=Gasto de caja', 'text=Lo que más ha salido >> nth=0', 'text=Cerrar caja y entregar cuentas'], { scroll: 'text=Cerrar caja y entregar cuentas' });
  await l.goto(URL + '/barra'); await l.waitForTimeout(1500);
  await foto(l, 'pedidos', ['.llamado >> nth=0', '.pedido-qr >> nth=0', '.pedido-qr >> nth=0 >> button.exito', '.pedido-qr >> nth=0 >> text=Rechazar']);
  await l.goto(URL + '/caja'); await l.waitForTimeout(1200);
  await l.locator('.mesas .mesa', { hasText: 'V2' }).click(); await l.waitForTimeout(1200);
  await l.goto(URL + '/barra'); await l.waitForTimeout(1500);
  await foto(l, 'preparar', ['.segmentos, .pestanas', 'text=Listo >> nth=0', 'text=Todo entregado'], { scroll: 'text=Por preparar y entregar' });
  await l.goto(URL + '/caja'); await l.waitForTimeout(1200);
  await l.locator('.mesas .mesa', { hasText: 'V2' }).click(); await l.waitForTimeout(1200);
  await foto(l, 'cuenta', ['.item-cuenta >> nth=0 >> .contador', '.buscador', '.platos .plato >> nth=0', '.barra-cobro button']);
  await l.click('.barra-cobro button'); await l.waitForTimeout(800);
  await foto(l, 'cobrar', ['.hoja h2', 'text=Efectivo >> nth=0', 'text=Transferencia >> nth=0', 'text=Descuento >> nth=0']);
  await l.keyboard.press('Escape');
  await l.goto(URL + '/caja'); await l.waitForTimeout(1200);
  await l.click('text=Cerrar caja y entregar cuentas'); await l.waitForTimeout(800);
  await foto(l, 'cerrar', ['.hoja h2', '.hoja input[inputmode=numeric]', '.hoja textarea']);
  await l.keyboard.press('Escape');
  // Sin señal
  await l.goto(URL + '/caja'); await l.waitForTimeout(1200);
  await l.context().setOffline(true);
  await l.click('text=Gasto de caja'); await l.waitForTimeout(500);
  await l.locator('.hoja input[inputmode=numeric]').first().fill('15000');
  await l.locator('.hoja input').nth(1).fill('Hielo y limones');
  await l.locator('.hoja button.primario, .hoja button.exito').last().click(); await l.waitForTimeout(1200);
  await foto(l, 'sin-senal', ['.estado-red', 'text=Hielo y limones >> nth=0'], { scroll: 'text=Gastos de caja' });
  await foto(l, 'sin-senal-arriba', ['.estado-red'], { scroll: 'arriba' });
  await l.context().setOffline(false);

  fs.writeFileSync(S + '/doc/pines.json', JSON.stringify(salida, null, 1));
  console.log('FALTAN:\n' + faltan.join('\n'));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
