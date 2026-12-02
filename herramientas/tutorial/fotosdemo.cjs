// Fotos ilustradas de ejemplo (emoji sobre un plato) para los datos de muestra locales.
const { chromium } = require('playwright');
const fs = require('fs');
const T = fs.readFileSync('/var/tmp/yonipg/tok', 'utf8').trim();
const F = { 1:['🍛','#ffe8a3'], 2:['🥩','#fde2d4'], 3:['🍲','#ffe8a3'], 4:['🥥','#dff3e6'], 23:['🥘','#fff1c4'], 26:['🥟','#ffe5b8'],
  31:['🍰','#fde6ef'], 28:['🥣','#e7f4d8'], 30:['🍨','#efe3fb'], 22:['🥚','#fff7dc'], 25:['🍌','#ecf6d2'], 16:['🐟','#d9eefc'], 15:['🍗','#ffe8cf'],
  17:['☕','#efe2d3'], 20:['🧃','#ffe3d6'],
  10:['🍸','#dff7ef'], 9:['🍹','#e3f7d8'], 12:['🍢','#ffe8cf'], 13:['🍟','#fff1c4'], 41:['🍺','#fff4c2'], 40:['🍺','#ffe0d6'], 49:['🍗','#ffe3cf'],
  48:['🌮','#fff0c9'], 39:['🍍','#fff6c8'], 38:['🥃','#f1e4d8'], 32:['🥃','#e9e2f7'], 36:['🍷','#fde3ea'], 6:['🍶','#dbeffc'], 8:['🥃','#efe6d6'] };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 800, height: 600 } });
  for (const [id, [e, c]] of Object.entries(F)) {
    await p.setContent(`<body style="margin:0;width:800px;height:600px;display:grid;place-items:center;
      background:radial-gradient(circle at 30% 20%, #ffffff 0, ${c} 55%, color-mix(in srgb, ${c} 70%, #9bb 30%) 100%)">
      <div style="width:430px;height:430px;border-radius:50%;background:radial-gradient(circle,#fff 58%,#eef3f7 60%,#fff 66%,#dfe7ee 100%);
      box-shadow:0 30px 60px rgba(30,50,70,.25);display:grid;place-items:center;font:250px 'Noto Color Emoji'">${e}</div></body>`);
    const jpg = await p.screenshot({ type: 'jpeg', quality: 82 });
    const r = await fetch(`http://localhost:5055/api/menu/items/${id}/foto`, { method: 'PUT', headers: { Authorization: 'Bearer ' + T, 'Content-Type': 'application/json' },
      body: JSON.stringify({ imagen: 'data:image/jpeg;base64,' + jpg.toString('base64') }) });
    if (!r.ok) console.log(id, r.status, await r.text());
  }
  console.log('listo'); await b.close();
})();
