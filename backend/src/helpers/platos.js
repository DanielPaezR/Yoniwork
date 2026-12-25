// Presentaciones e ingredientes de los platos, y el armado de una línea de
// pedido (precio y descripción) a partir de lo que eligió el mesero o el
// cliente. El precio siempre se calcula aquí, nunca se confía en el celular.

// Agrega a cada plato sus presentaciones e ingredientes activos.
// Bebidas del día del negocio (las que escribieron hoy, hora Colombia).
// Más las fijas del negocio (guandolo…): si hoy no escribieron jugos, se
// ofrece "Jugo del día" junto a las fijas.
async function bebidasDeHoy(db, negocioId) {
  const { rows: [m] } = await db.query(
    `SELECT (SELECT bebidas FROM menu_dia WHERE negocio_id = n.id AND fecha = (now() AT TIME ZONE 'America/Bogota')::date) AS bebidas,
            n.bebidas_fijas AS fijas
       FROM negocios n WHERE n.id = $1`, [negocioId]);
  const hoy = Array.isArray(m?.bebidas) ? m.bebidas : [];
  const fijas = Array.isArray(m?.fijas) ? m.fijas : [];
  const lista = [...(hoy.length || !fijas.length ? hoy : ['Jugo del día']), ...fijas];
  return lista.filter((b, i) => lista.findIndex(x => x.toLowerCase() === b.toLowerCase()) === i);
}

// Una o varias bebidas de un plato, ya validadas contra las de hoy:
// ['Jugo del día', 'Jugo del día', 'Guandolo'] o "2× Jugo del día + Guandolo"
// → "2× Jugo del día + Guandolo". null = ninguna; undefined = alguna no va hoy.
// El personal también puede anotar la jarra: "Jarra de guandolo" (sin precio).
const jarraDe = b => `Jarra de ${b.charAt(0).toLowerCase()}${b.slice(1)}`;
function etiquetaBebidas(valor, deHoy, jarras = true) {
  const permitidas = [...deHoy, ...(jarras ? deHoy.map(jarraDe) : [])];
  const partes = Array.isArray(valor) ? valor.map(v => String(v)) : String(valor || '').split(' + ');
  const cuenta = new Map();
  for (const parte of partes.slice(0, 40)) {
    const p = parte.trim();
    if (!p) continue;
    const m = p.match(/^(\d{1,2})\s*×\s*(.+)$/);
    const nombre = (m ? m[2] : p).trim().toLowerCase();
    const b = permitidas.find(x => x.toLowerCase() === nombre);
    if (!b) return undefined;
    cuenta.set(b, (cuenta.get(b) || 0) + (m ? Number(m[1]) : 1));
  }
  if (!cuenta.size) return null;
  if ([...cuenta.values()].reduce((a, n) => a + n, 0) > 40) return undefined;
  return [...cuenta].map(([b, n]) => (n > 1 ? `${n}× ${b}` : b)).join(' + ');
}

// El menú del día se escoge por plato: los de hoy (Sopa de guineo, Pollo
// sudado…), cada uno con su botón y, si trae varios, los secos para escoger.
async function platosDelDia(db, negocioId) {
  const { platosHoy } = require('../rutas/dia');
  const { platos, fijos } = await platosHoy(db, negocioId);
  // Los fijos acompañan a los de hoy; si hoy no han escogido, no hay menú.
  return (platos.length ? [...platos, ...fijos] : []).map(({ nombre, incluye, secos, tipo, sopa }) => ({ nombre, incluye, secos, tipo, ...(tipo === 'menu' ? { sopa } : {}) }));
}

const { tipoDia } = require('./tipoDia');

// "Carne molida" → "Seco con carne molida" (igual que el frontend).
const nombreSeco = s => (/^seco/i.test(s) ? s : `Seco ${/^(con|de) /i.test(s) ? '' : 'con '}${s.charAt(0).toLowerCase()}${s.slice(1)}`);

// Sopa y seco del menú del día se escogen aparte: sopa con cualquier seco,
// solo el seco, o solo la sopa. Los secos de una sopa (con carne molida, con
// res…) también se pueden pedir solos o con otra sopa. Las sopas que van fijas
// (frijoles) cobran su precio de la carta en vez del precio del menú, y solas
// (sin seco) el suyo, si se lo pusieron.
// El seco de un menú completo que solo dice la sopa (igual que el frontend).
const secoDe = sopa => `Seco de ${sopa.charAt(0).toLowerCase()}${sopa.slice(1)}`;

function partesDia(delDia, fijas, precios, secoIncluye = '') {
  const igual = (a, b) => a.toLowerCase() === b.toLowerCase();
  const sopas = delDia.filter(p => p.tipo === 'sopa').map(({ nombre, incluye, secos }) => ({ nombre, incluye, secos: secos || [] }));
  for (const f of fijas) if (!sopas.some(x => igual(x.nombre, f.nombre))) sopas.push({ nombre: f.nombre, incluye: '', secos: [], precio: f.precio, solo: f.solo > 0 ? f.solo : null, item_id: f.id });
  const secos = [];
  const seco = (nombre, incluye = '') => { if (!secos.some(x => igual(x.nombre, nombre))) secos.push({ nombre, incluye }); };
  for (const x of sopas) for (const s of x.secos) seco(s);
  for (const p of delDia.filter(x => x.tipo !== 'sopa' && x.tipo !== 'menu')) {
    if (p.secos?.length > 1) for (const s of p.secos) seco(`${p.nombre} · ${s}`, p.incluye);
    else seco(p.nombre, p.incluye);
  }
  // Menús completos: se piden con un toque. Su sopa y su seco quedan marcados
  // (de_menu): no salen como botón suelto, pero se puede quitar uno de los dos.
  const de = (lista, nombre, mas) => {
    if (!lista.some(x => igual(x.nombre, nombre))) lista.push({ nombre, incluye: '', ...mas, de_menu: true });
    return lista.find(x => igual(x.nombre, nombre)).nombre;
  };
  const completos = delDia.filter(p => p.tipo === 'menu' && p.sopa)
    .map(p => ({ sopa: de(sopas, p.sopa, { secos: [] }), seco: de(secos, p.secos?.[0] || secoDe(p.sopa)), incluye: p.incluye, ...(p.secos?.[0] ? {} : { propio: true }) }));
  // Lo que trae el seco es igual para todos: va una vez y no en cada plato.
  if (secoIncluye) for (const x of [...completos, ...secos]) x.incluye = '';
  return { completos, sopas, secos, seco_incluye: secoIncluye, menu: precios.menu, solo_sopa: precios.solo_sopa > 0 ? precios.solo_sopa : null, solo_seco: precios.solo_seco > 0 ? precios.solo_seco : null, precios_secos: precios.precios_secos || [] };
}

// Lo que vale cada combinación; null = el precio del menú. sopa: la elegida;
// seco: su nombre. Sola, cada una vale lo suyo; juntas, el menú (más lo que
// el seco valga de más). Una sopa fija con precio propio se suma al seco.
// Lo mismo que calcula la app (servicios/platos.js).
const limpio = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// El seco propio de una sopa ("Seco de sopa de tilapia") vale lo normal.
const precioSeco = (partes, nombre) => (partes.completos || []).some(m => m.propio && m.seco === nombre) ? null : (partes.precios_secos || []).find(x => limpio(nombre).includes(limpio(x.nombre)))?.precio || null;
function precioPartes(partes, sopa, seco) {
  const normal = partes.solo_seco || partes.menu, propio = seco ? precioSeco(partes, seco) : null;
  if (!sopa) return propio || (seco ? partes.solo_seco : null);
  if (!seco) return sopa.solo || sopa.precio || partes.solo_sopa;
  if (sopa.solo) return sopa.solo + (propio || normal);
  const extra = propio ? propio - normal : 0;
  return sopa.precio || extra ? (sopa.precio || partes.menu) + extra : null;
}

// Lo que pidieron del menú del día: { sopa, seco } con el nombre; vacío = no la
// piden. Van sueltas: basta con una.
// Devuelve lo elegido (para la cuenta y la cocina) y el precio, si cambia.
function elegirPartes(partes, dia, publico) {
  const escoger = (lista, v) => {
    const n = (typeof v === 'string' ? v : '').trim().slice(0, 100);
    if (!n) return null;
    const x = lista.find(o => o.nombre.toLowerCase() === n.toLowerCase());
    if (!x && publico) throw new ErrorLinea(`${n} ya no está en el menú de hoy`);
    return x || { nombre: n }; // uno que ya quitaron de hoy, al cambiar algo ya pedido
  };
  const sopa = escoger(partes.sopas, dia.sopa), seco = escoger(partes.secos, dia.seco);
  if (!sopa && !seco) throw new ErrorLinea('Elige la sopa o el seco del menú del día');
  return {
    elegidas: [
      ...(sopa ? [{ grupo: 'Sopa del día', nombre: sopa.nombre, precio: 0 }] : []),
      ...(seco ? [{ grupo: 'Seco del día', nombre: nombreSeco(seco.nombre), precio: 0 }] : []),
    ],
    precio: precioPartes(partes, sopa, seco?.nombre),
  };
}

async function conOpciones(db, items) {
  if (!items.length) return items;
  const ids = items.map(i => i.id);
  const { rows: menusDia } = await db.query('SELECT id, negocio_id, precio_solo_sopa::float AS solo_sopa, precio_solo_seco::float AS solo_seco, precios_secos, COALESCE((SELECT p.precio FROM menu_presentaciones p WHERE p.item_id = menu_items.id AND p.activo ORDER BY p.orden, p.id LIMIT 1), precio)::float AS menu FROM menu_items WHERE id = ANY($1::int[]) AND nombre ~* $2',
    [ids, '^[[:space:]]*(men[uú][[:space:]]+del[[:space:]]+d[ií]a|almuerzo[[:space:]]+del[[:space:]]+d[ií]a|corrientazo)']);
  const delDia = {}, fijas = {}, secoTrae = {};
  for (const n of new Set(menusDia.map(x => x.negocio_id))) {
    delDia[n] = await platosDelDia(db, n);
    secoTrae[n] = (await db.query('SELECT seco_incluye FROM negocios WHERE id = $1', [n])).rows[0]?.seco_incluye || '';
    fijas[n] = (await db.query(
      `SELECT id, nombre, fijo_dia_tipo, precio_solo_sopa::float AS solo, COALESCE((SELECT p.precio FROM menu_presentaciones p WHERE p.item_id = mi.id AND p.activo ORDER BY p.orden, p.id LIMIT 1), precio)::float AS precio
         FROM menu_items mi WHERE negocio_id = $1 AND fijo_dia AND activo AND disponible ORDER BY orden, nombre`, [n]))
      .rows.filter(x => x.precio > 0 && tipoDia(x.nombre, x.fijo_dia_tipo) === 'sopa');
  }
  const deSopas = new Map(menusDia.map(x => [x.id, {
    precio_solo_sopa: x.solo_sopa, precio_solo_seco: x.solo_seco, precios_secos: x.precios_secos || [],
    ...(delDia[x.negocio_id].length ? { partes_dia: partesDia(delDia[x.negocio_id], fijas[x.negocio_id], x, secoTrae[x.negocio_id]) } : {}),
  }]));
  const deMenuDia = new Map(menusDia.map(x => [x.id, delDia[x.negocio_id]]));
  // Platos que traen bebida del día: se les pegan las bebidas de hoy.
  const { rows: conBebida } = await db.query(
    'SELECT id, negocio_id FROM menu_items WHERE id = ANY($1::int[]) AND incluye_bebida', [ids]);
  const bebidas = {};
  for (const n of new Set(conBebida.map(x => x.negocio_id))) bebidas[n] = await bebidasDeHoy(db, n);
  const deBebida = new Map(conBebida.map(x => [x.id, bebidas[x.negocio_id]]));
  // Platos de la carta que van fijos con los botones del menú del día.
  const { rows: fijos } = await db.query('SELECT id, nombre, fijo_dia_tipo, precio_solo_sopa::float AS solo FROM menu_items WHERE id = ANY($1::int[]) AND fijo_dia', [ids]);
  const deFijos = new Map(fijos.map(x => [x.id, { fijo_dia_tipo: tipoDia(x.nombre, x.fijo_dia_tipo), precio_solo_sopa: x.solo }]));
  const [pres, ings] = await Promise.all([
    db.query(
      `SELECT id, item_id, nombre, precio::float AS precio, agotado FROM menu_presentaciones
       WHERE item_id = ANY($1::int[]) AND activo ORDER BY orden, id`, [ids]),
    db.query(
      `SELECT id, item_id, nombre, tipo, precio::float AS precio, presentaciones, grupo, agotado FROM menu_ingredientes
       WHERE item_id = ANY($1::int[]) AND activo ORDER BY tipo DESC, orden, id`, [ids]),
  ]);
  return items.map(i => ({
    ...i,
    presentaciones: pres.rows.filter(p => p.item_id === i.id).map(({ item_id, ...p }) => p),
    ingredientes: ings.rows.filter(g => g.item_id === i.id).map(({ item_id, ...g }) => g),
    platos_dia: deMenuDia.get(i.id) || [],
    ...(deMenuDia.has(i.id) ? { es_menu_dia: true, ...deSopas.get(i.id) } : {}), // aunque hoy no hayan escogido los platos
    incluye_bebida: deBebida.has(i.id),
    fijo_dia: deFijos.has(i.id),
    ...(deFijos.get(i.id) || {}),
    bebidas: deBebida.get(i.id) || [],
  }));
}

// Se acabó todo lo que se puede escoger (todas las carnes): el plato entero
// queda agotado (igual que el frontend).
function sinOpciones(i) {
  const pres = i.presentaciones || [];
  return (pres.length > 0 && pres.every(p => p.agotado))
    || gruposDe(i.ingredientes || [], g => !g.presentaciones?.length).some(g => g.opciones.every(o => o.agotado));
}

// Precio 0 = a ese plato (o presentación, o adición) aún no le ponen precio:
// no se vende ni sale en la carta pública.
function soloConPrecio(items) {
  return items.map(i => ({
    ...i,
    presentaciones: (i.presentaciones || []).filter(p => p.precio > 0),
    ingredientes: (i.ingredientes || []).filter(g => g.tipo !== 'extra' || g.precio > 0), // las opciones pueden no tener recargo
  })).filter(i => (i.presentaciones.length ? true : i.precio > 0))
    .map(i => ({ ...i, disponible: i.disponible && !sinOpciones(i) }));
}

class ErrorLinea extends Error {}

// Grupos de opciones (Sabor, Proteína…) que aplican: [{ grupo, opciones }].
function gruposDe(ingredientes, aplica) {
  const grupos = new Map();
  for (const g of ingredientes) {
    if (g.tipo !== 'opcion' || !aplica(g)) continue;
    const k = (g.grupo || 'Opción').trim();
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(g);
  }
  return [...grupos].map(([grupo, opciones]) => ({ grupo, opciones }));
}

// Lo que se eligió de cada grupo (ids). Falta uno → error con el grupo.
// "Con leche" del grupo Chocolate se guarda "Chocolate con leche" (igual que el frontend).
// "Normal" del grupo Huevo, "Huevo normal"; del grupo Huevos, "Huevos normales".
const seUne = nombre => /^((con|sin|en) |normal$)/i.test(nombre.trim());
const nombreElegida = (grupo, nombre) => (seUne(nombre) && grupo ? `${grupo.trim()} ${nombre.trim().toLowerCase()}`.replace(/^((?:\S+ )*\S+s) normal$/i, '$1 normales') : nombre);

function elegirDeGrupos(grupos, ids, nombre) {
  const elegidas = [];
  for (const { grupo, opciones } of grupos) {
    const o = opciones.find(x => ids.has(x.id));
    if (!o) throw new ErrorLinea(`Elige ${grupo.toLowerCase()} de ${nombre}`);
    elegidas.push({ grupo, nombre: nombreElegida(grupo, o.nombre), precio: o.precio });
  }
  return elegidas;
}

// linea = { menu_item_id, presentacion_id?, sin?: [ids], extras?: [ids], adiciones?: [ids de productos], cantidad?, notas?, puesto? }
// adiciones = productos de una categoría de adiciones (porción de arroz,
// huevo…) que se suman al plato con su precio de la carta.
async function armarLinea(db, negocioId, linea, { publico = false } = {}) {
  const { rows: [plato] } = await db.query(
    `SELECT mi.id, mi.nombre, mi.precio::float AS precio, mi.disponible, COALESCE(mc.adiciones, false) AS es_adicion, mc.destino
     FROM menu_items mi LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
     WHERE mi.id = $1 AND mi.negocio_id = $2 AND mi.activo ${publico ? 'AND mi.visible_publico' : ''}`,
    [Number(linea.menu_item_id) || 0, negocioId]);
  if (!plato) throw new ErrorLinea('Ese plato no existe en el menú');
  if (publico && !plato.disponible) throw new ErrorLinea(`${plato.nombre} se agotó`);
  const [completo] = await conOpciones(db, [plato]);

  let precio = plato.precio, presentacion = null;
  if (completo.presentaciones.length) {
    presentacion = completo.presentaciones.find(p => p.id === Number(linea.presentacion_id)) || (completo.presentaciones.length === 1 ? completo.presentaciones[0] : null);
    if (!presentacion) throw new ErrorLinea(`Falta escoger cuál ${plato.nombre}: ${completo.presentaciones.map(p => p.nombre).join(', ')}`);
    if (publico && presentacion.agotado) throw new ErrorLinea(`Se acabó ${plato.nombre} ${presentacion.nombre.toLowerCase()}. Escoge otra opción`);
    precio = presentacion.precio;
  }
  if (!(precio > 0)) throw new ErrorLinea(`A ${plato.nombre}${presentacion && completo.presentaciones.length > 1 ? ` (${presentacion.nombre})` : ''} aún no le han puesto precio`);
  const aplica = g => !g.presentaciones?.length || (presentacion && g.presentaciones.includes(presentacion.id));
  const ids = v => new Set((Array.isArray(v) ? v : []).map(Number));
  const sinIds = ids(linea.sin), extraIds = ids(linea.extras);
  const sin = completo.ingredientes.filter(g => g.tipo === 'quitar' && aplica(g) && sinIds.has(g.id));
  const extras = completo.ingredientes.filter(g => g.tipo === 'extra' && g.precio > 0 && aplica(g) && extraIds.has(g.id));
  // Adiciones de la carta: id, o "id:opción" si la adición tiene opciones
  // (porción de carne: res, cerdo…).
  const adPedidas = (Array.isArray(linea.adiciones) ? linea.adiciones : []).slice(0, 20)
    .map(a => String(a).split(':').map(Number)).filter(([id]) => id && id !== plato.id);
  if (adPedidas.length && !plato.es_adicion && plato.destino !== 'barra') {
    const { rows } = await db.query(
      `SELECT mi.id, mi.nombre, mi.precio::float AS precio FROM menu_items mi JOIN menu_categorias mc ON mc.id = mi.categoria_id AND mc.adiciones AND mc.activo
       WHERE mi.id = ANY($1::int[]) AND mi.negocio_id = $2 AND mi.activo AND mi.disponible AND mi.precio > 0 ORDER BY mi.orden, mi.nombre`,
      [adPedidas.map(a => a[0]), negocioId]);
    const conOps = await conOpciones(db, rows);
    for (const a of conOps) {
      const grupos = gruposDe(a.ingredientes, g => !g.presentaciones?.length);
      for (const [id, op] of adPedidas.filter(x => x[0] === a.id)) {
        // En los almuerzos el huevo se pide sin decir cómo va.
        if (!grupos.length || (!op && /^huevos?\b/i.test(grupos[0].grupo))) { extras.push({ nombre: a.nombre, precio: a.precio }); continue; }
        const [e] = elegirDeGrupos(grupos.slice(0, 1), new Set([op]), a.nombre);
        const o = grupos[0].opciones.find(x => x.id === op);
        if (publico && o.agotado) throw new ErrorLinea(`Se acabó ${o.nombre.toLowerCase()} de ${a.nombre}`);
        extras.push({ nombre: seUne(o.nombre) ? nombreElegida(a.nombre, o.nombre) : `${a.nombre} (${e.nombre})`, precio: a.precio + e.precio });
      }
    }
  }
  // Opciones para elegir del plato (sabor, proteína…): una por grupo.
  // Un grupo que se llama como algo que quitaron (Chocolate) ya no aplica.
  const quitados = new Set(sin.map(g => g.nombre.trim().toLowerCase()));
  const elegidas = elegirDeGrupos(gruposDe(completo.ingredientes, g => aplica(g) && !quitados.has((g.grupo || '').trim().toLowerCase())), ids(linea.elegidas), plato.nombre);
  if (publico) {
    const op = ids(linea.elegidas), no = completo.ingredientes.find(g => g.tipo === 'opcion' && g.agotado && op.has(g.id));
    if (no) throw new ErrorLinea(`Se acabó ${no.nombre.toLowerCase()} de ${plato.nombre}. Escoge otra opción`);
  }
  // Menú del día: cuál de los platos de hoy (si hay uno solo, ese) y su seco.
  const pedido = String(linea.plato_dia || '').trim();
  if (completo.es_menu_dia && linea.dia && typeof linea.dia === 'object') {
    const e = elegirPartes(completo.partes_dia || { sopas: [], secos: [] }, linea.dia, publico);
    elegidas.unshift(...e.elegidas);
    if (e.precio) precio = e.precio;
  } else if (completo.platos_dia.length || (completo.es_menu_dia && pedido && !publico)) {
    const pd = completo.platos_dia.find(p => p.nombre.toLowerCase() === pedido.toLowerCase())
      || (!pedido && completo.platos_dia.length === 1 ? completo.platos_dia[0] : null)
      || (!publico && pedido ? { nombre: pedido.slice(0, 80), secos: null } : null); // uno que ya quitaron de hoy, al cambiar algo ya pedido
    if (!pd) throw new ErrorLinea(pedido ? `${pedido.slice(0, 80)} ya no está en el menú de hoy` : `Elige cuál plato del día es ${plato.nombre}`);
    const seco = String(linea.seco || '').trim().slice(0, 60);
    const s = !pd.secos ? seco || null
      : pd.secos.find(x => nombreSeco(x).toLowerCase() === nombreSeco(seco).toLowerCase()) || (pd.secos.length === 1 ? pd.secos[0] : null);
    if (pd.secos?.length && !s) throw new ErrorLinea(`Elige el seco de ${pd.nombre}: ${pd.secos.join(' o ').toLowerCase()}`);
    elegidas.unshift({ grupo: 'Plato del día', nombre: pd.nombre, precio: 0 }, ...(s ? [{ grupo: 'Seco del día', nombre: nombreSeco(s), precio: 0 }] : []));
  }
  precio += elegidas.reduce((a, e) => a + e.precio, 0);
  precio += extras.reduce((a, g) => a + g.precio, 0);
  // Bebida del día: si hoy hay bebidas escritas, se elige una. El cliente
  // (QR, domicilio) la elige con el plato; el mesero la puede anotar al
  // final, cuando ofrece las bebidas, así que para él no es obligatoria.
  let bebida = null;
  if (completo.bebidas.length) {
    bebida = etiquetaBebidas(linea.bebida, completo.bebidas, !publico) || null;
    if (!bebida && publico) throw new ErrorLinea(`Elige la bebida del día de ${plato.nombre}`);
    // El cliente elige una para cada uno: 2 bandejas con guandolo son 2 guandolos.
    const n = Math.min(40, Math.floor(Number(linea.cantidad) || 1));
    if (publico && n > 1 && completo.bebidas.includes(bebida)) bebida = `${n}× ${bebida}`;
  } else if (!publico && linea.bebida) {
    // Un plato que no trae bebida también puede llevar una: se cobra como extra.
    bebida = etiquetaBebidas(linea.bebida, await bebidasDeHoy(db, negocioId)) || null;
  }

  const llevar = linea.llevar === true || linea.opciones?.llevar === true;
  const opciones = presentacion || elegidas.length || sin.length || extras.length || bebida || llevar ? {
    ...(presentacion && completo.presentaciones.length > 1 ? { presentacion: presentacion.nombre } : {}),
    ...(elegidas.length ? { elegidas } : {}),
    ...(sin.length ? { sin: sin.map(g => g.nombre) } : {}),
    ...(extras.length ? { extras: extras.map(g => ({ nombre: g.nombre, precio: g.precio })) } : {}),
    ...(bebida ? { bebida } : {}),
    ...(llevar ? { llevar: true } : {}),
  } : null;
  const puesto = Math.floor(Number(linea.puesto));
  return {
    menu_item_id: plato.id,
    nombre: plato.nombre,
    precio,
    presentacion_id: presentacion?.id || null,
    opciones: opciones && Object.keys(opciones).length ? opciones : null,
    cantidad: Math.min(50, Math.max(1, Math.floor(Number(linea.cantidad) || 1))),
    notas: typeof linea.notas === 'string' && linea.notas.trim() ? linea.notas.trim().slice(0, 200) : null,
    puesto: puesto >= 1 && puesto <= 30 ? puesto : null,
  };
}

// Siguiente número de comanda del turno (empieza en 1 cada día).
async function nuevaComanda(db, { cuentaId, turnoId, usuarioId = null, origen = 'personal', uuid = null }) {
  await db.query('SELECT pg_advisory_xact_lock(4242, $1)', [turnoId || 0]);
  // Si a esa cuenta todavía le falta algo por salir de la cocina, lo nuevo es
  // un adicional de ese pedido: la cocina lo ve en la misma tarjeta.
  const { rows: [abierta] } = await db.query(
    `SELECT COALESCE(k.adicional_de, k.id) AS id, COALESCE((SELECT kr.numero FROM comandas kr WHERE kr.id = k.adicional_de), k.numero) AS numero FROM cuenta_items i JOIN comandas k ON k.id = i.comanda_id
     LEFT JOIN menu_items mi ON mi.id = i.menu_item_id LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
     WHERE i.cuenta_id = $1 AND i.estado = 'pendiente' AND COALESCE(mc.destino, 'cocina') = 'cocina' ORDER BY k.id DESC LIMIT 1`, [cuentaId]);
  const { rows: [c] } = await db.query(
    `INSERT INTO comandas (cuenta_id, turno_caja_id, numero, usuario_id, origen, client_uuid, adicional_de)
     VALUES ($1, $2, (SELECT COALESCE(MAX(numero), 0) + 1 FROM comandas WHERE turno_caja_id = $2), $3, $4, $5, $6)
     RETURNING id, numero`, [cuentaId, turnoId, usuarioId, origen, uuid, abierta?.id || null]);
  return abierta ? { ...c, numero: abierta.numero, adicional: true } : c; // para el personal, el número es el del pedido
}

module.exports = { gruposDe, bebidasDeHoy, etiquetaBebidas, conOpciones, soloConPrecio, armarLinea, ErrorLinea, nuevaComanda };
