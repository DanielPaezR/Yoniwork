// Capturas de la agenda de Yoni (semana, mes y la hoja para agregar).
// Uso: node capturas3.cjs   (con el servidor local en :5055 y datos de prueba)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const URL = 'http://localhost:5055';
const pines = JSON.parse(fs.readFileSync(__dirname + '/pines.json'));

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['Pixel 7'], timezoneId: 'America/Bogota' })).newPage();
  p.on('dialog', d => d.accept());
  await p.goto(URL + '/');
  await p.fill('input[autocomplete=username]', 'yoni'); await p.fill('input[type=password]', 'secreto123');
  await p.click('button:has-text("Entrar")'); await p.waitForTimeout(1500);
  await p.evaluate(() => localStorage.setItem('agenda_vista', 'semana'));

  async function foto(id, sels, pg = p) {
    const p = pg;
    await p.waitForTimeout(700);
    const vp = p.viewportSize(), lista = [];
    for (const sel of sels) {
      const c = await p.locator(sel).first().boundingBox().catch(() => null);
      if (!c || c.y + c.height < 0 || c.y > vp.height) { console.log('FALTA', id, sel); lista.push(null); continue; }
      lista.push({ x: +(100 * (c.x + c.width / 2) / vp.width).toFixed(1), y: +(100 * (c.y + c.height / 2) / vp.height).toFixed(1),
        w: +(100 * c.width / vp.width).toFixed(1), h: +(100 * c.height / vp.height).toFixed(1) });
    }
    await p.screenshot({ path: `${__dirname}/capturas/${id}.png` });
    pines[id] = lista;
    console.log('✓', id);
  }

  await p.goto(URL + '/agenda'); await p.waitForSelector('.ag-tarjeta');
  await foto('agenda', ['.ag-atrasados', '.ag-proximo', '.crono-vistas', '.ag-pildora', '.ag-tarjeta:not(.auto) >> nth=0', '.ag-check', '.fab']);
  await p.click('.segmento:has-text("Mes")'); await p.waitForSelector('.ag-barra');
  await p.evaluate(() => window.scrollTo(0, document.querySelector('.crono-barra').getBoundingClientRect().top + scrollY - 10));
  await foto('agenda-mes', ['.mes-dia.hoy', '.ag-barra:not(.auto) >> nth=2', '.crono-nav']);
  await p.click('.segmento:has-text("Semana")');
  await p.click('.fab');
  await p.fill('input[placeholder^="Ej:"]', 'Reunión con el alcalde');
  await p.click('.ag-fechas >> text=Mañana');
  await p.fill('input[type=time] >> nth=0', '15:30');
  await p.evaluate(() => { document.querySelector('.hoja').scrollTop = 0 });
  await foto('agenda-nuevo', ['.ag-tipo.activo', 'input[placeholder^="Ej:"]', '.ag-fechas', '.ag-interruptor']);
  await p.click('.hoja-titulo button[aria-label=Cerrar]');
  // Una lista abierta con cosas hechas y sin hacer (en los datos de prueba, "Quince de Valentina").
  await p.click('.segmento:has-text("Listas")'); await p.waitForSelector('.lista-tarjeta');
  await p.click('.lista-tarjeta:has-text("Quince")'); await p.waitForSelector('.lista-agregar');
  await foto('agenda-listas', ['.segmento:has-text("Listas")', '.lista-agregar', '.lista-cosa:not(.hecho) .lista-marca', '.lista-cosa.hecho', '.lista-acciones']);
  // Compartir la lista y lo que ven los demás con el enlace.
  await p.click('.lista-compartir'); await p.waitForSelector('.lista-enlace');
  await foto('agenda-compartir', ['text=Enviar enlace', '.lista-enlace', '.lista-permiso >> nth=0', '.lista-permiso >> nth=1']);
  const token = await p.evaluate(() => document.querySelector('.lista-enlace').innerText.split('/l/')[1]);
  const otro = await (await b.newContext({ ...devices['Pixel 7'], timezoneId: 'America/Bogota' })).newPage();
  await otro.evaluate(() => {}).catch(() => {});
  await otro.goto(`${URL}/l/${token.trim()}`); await otro.waitForSelector('.lp-cab');
  await otro.evaluate(() => localStorage.setItem('lista_nombre', 'Carlos')); await otro.reload(); await otro.waitForSelector('.lp-cab');
  await foto('lista-publica', ['.lp-cab', '.lp-pedir', '.lp-permiso', '.lista-quien'], otro);
  await p.evaluate(() => localStorage.setItem('agenda_vista', 'semana'));
  fs.writeFileSync(__dirname + '/pines.json', JSON.stringify(pines, null, 1));
  await b.close();
})();
