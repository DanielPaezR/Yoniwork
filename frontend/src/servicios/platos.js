// Presentaciones e ingredientes de un plato: lo mismo que calcula el
// servidor (helpers/platos.js), para mostrar el precio al instante y sin señal.

// "Carne molida" → "Seco con carne molida".
export const nombreSeco = s => (/^seco/i.test(s) ? s : `Seco ${/^(con|de) /i.test(s) ? '' : 'con '}${s.charAt(0).toLowerCase()}${s.slice(1)}`)

// El menú del día: los menús completos, las sopas y los secos.
export const TIPOS_DIA = [['menu', '🍱 Menú completo'], ['sopa', '🍲 Sopas'], ['seco', '🍽️ Secos']]
export const porTipoDia = (lista, tipo = x => x.tipo) => TIPOS_DIA
  .map(([k, titulo]) => ({ k, titulo, lista: lista.filter(x => (['menu', 'sopa'].includes(tipo(x)) ? tipo(x) : 'seco') === k) }))
  .filter(g => g.lista.length)

// Lo que vale cada combinación del menú del día; null = el precio del menú.
// Sola, cada parte vale lo suyo; juntas, el menú (más lo que el seco valga de
// más). Una sopa fija con precio propio se suma al seco.
const limpio = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
// El seco propio de una sopa ("Seco de sopa de tilapia") vale lo normal.
export const precioSeco = (partes, nombre) => (partes.completos || []).some(m => m.propio && m.seco === nombre) ? null : (partes.precios_secos || []).find(x => limpio(nombre).includes(limpio(x.nombre)))?.precio || null
export function precioPartes(partes, nombreSopa, seco) {
  const sopa = nombreSopa ? partes.sopas.find(x => x.nombre === nombreSopa) || {} : null
  const normal = partes.solo_seco || partes.menu, propio = seco ? precioSeco(partes, seco) : null
  if (!sopa) return propio || (seco ? partes.solo_seco : null)
  if (!seco) return sopa.solo || sopa.precio || partes.solo_sopa
  if (sopa.solo) return sopa.solo + (propio || normal)
  const extra = propio ? propio - normal : 0
  return sopa.precio || extra ? (sopa.precio || partes.menu) + extra : null
}
// Sopa y seco del menú del día: { sopa, seco } con el nombre; vacío = no la
// piden. Van sueltos: basta con uno. Lo mismo que calcula el servidor (elegirPartes).
export function partesElegidas(partes, dia) {
  const v = { sopa: dia?.sopa || '', seco: dia?.seco || '' }
  const faltan = v.sopa || v.seco ? [] : ['la sopa o el seco']
  return {
    dia: v, faltan,
    precio: faltan.length ? null : precioPartes(partes, v.sopa, v.seco),
    elegidas: [
      ...(v.sopa ? [{ grupo: 'Sopa del día', nombre: v.sopa, precio: 0 }] : []),
      ...(v.seco ? [{ grupo: 'Seco del día', nombre: nombreSeco(v.seco), precio: 0 }] : []),
    ],
  }
}

// El seco de un menú completo que solo dice la sopa (igual que el servidor).
export const secoDe = sopa => `Seco de ${sopa.charAt(0).toLowerCase()}${sopa.slice(1)}`
export const nombreMenu = m => (m.propio ? m.sopa : `${m.sopa} + ${m.seco}`)

// El menú completo (sopa con su seco) de una línea. Si le quitaron una de las
// dos, se reconoce por la que queda, cuando solo un menú completo la lleva.
export function completoDe(partes, dia) {
  const l = partes?.completos || []
  if (dia?.sopa && dia?.seco) {
    const suyos = l.filter(m => m.sopa === dia.sopa)
    // Con otro seco sigue siendo el menú de esa sopa.
    return suyos.find(m => m.seco === dia.seco) || (suyos.length === 1 ? suyos[0] : null)
  }
  const k = dia?.sopa ? 'sopa' : dia?.seco ? 'seco' : null
  if (!k || !partes[k === 'sopa' ? 'sopas' : 'secos'].find(x => x.nombre === dia[k])?.de_menu) return null
  const suyos = l.filter(m => m[k] === dia[k])
  return suyos.length === 1 ? suyos[0] : null
}

export const tieneOpciones = (p, generales = []) => !!p.partes_dia || (p.platos_dia?.length || 0) > 1 || (p.platos_dia || []).some(x => x.secos?.length > 1) || (p.presentaciones?.length || 0) > 1 || (p.ingredientes?.length || 0) > 0 || generales.length > 0 || (p.bebidas?.length || 0) > 0

// Grupos de opciones para elegir una (Sabor, Proteína…) que aplican a la
// presentación: [{ grupo, opciones: [{ id, nombre, precio }] }].
// Un grupo que se llama como algo que se puede quitar (Chocolate: con leche /
// sin leche) depende de eso: si lo quitan, el grupo no aplica. sin = ids quitados.
export function gruposDe(p, presId, sin = []) {
  const pres = presentacionDe(p, presId)
  const quitados = new Set((p.ingredientes || []).filter(g => g.tipo === 'quitar' && sin.includes(g.id)).map(g => g.nombre.trim().toLowerCase()))
  const grupos = new Map()
  for (const g of p.ingredientes || []) {
    if (g.tipo !== 'opcion' || (g.presentaciones?.length && !(pres && g.presentaciones.includes(pres.id)))) continue
    if (quitados.has((g.grupo || '').trim().toLowerCase())) continue
    const k = (g.grupo || 'Opción').trim()
    if (!grupos.has(k)) grupos.set(k, [])
    grupos.get(k).push(g)
  }
  return [...grupos].map(([grupo, opciones]) => ({ grupo, opciones }))
}

// "Con leche" del grupo Chocolate se guarda como "Chocolate con leche", para
// que en la cocina y en la cuenta se entienda solo.
// "Normal" del grupo Huevo, "Huevo normal"; del grupo Huevos, "Huevos normales".
const seUne = nombre => /^((con|sin|en) |normal$)/i.test(nombre.trim())
export const nombreElegida = (grupo, nombre) => (seUne(nombre) && grupo ? `${grupo.trim()} ${nombre.trim().toLowerCase()}`.replace(/^((?:\S+ )*\S+s) normal$/i, '$1 normales') : nombre)

// Precio 0 = aún no le ponen precio (no se vende).
export const sinPrecio = p => (p.presentaciones?.length ? !p.presentaciones.some(x => x.precio > 0) : !(p.precio > 0))

// Adiciones de la carta (porción de arroz, huevo…) que se le pueden sumar a
// este plato: las de las categorías de adiciones, si el plato es de cocina.
export function generalesDe(p, menu) {
  const cats = menu?.categorias || []
  const cat = cats.find(c => c.id === p.categoria_id)
  if (!cat || cat.adiciones || cat.destino === 'barra') return []
  const deAdiciones = new Set(cats.filter(c => c.adiciones).map(c => c.id))
  const lista = []
  for (const i of menu.items || []) {
    if (!deAdiciones.has(i.categoria_id) || i.id === p.id || !i.disponible || !(i.precio > 0)) continue
    // Una adición con opciones (porción de carne: res, cerdo…) sale una vez por opción.
    const [g] = gruposDe(i)
    // Cómo va el huevo (con aliños o normal) solo se pregunta en los desayunos.
    if (!g || (/^huevos?\b/i.test(g.grupo) && !/desayuno/i.test(cat.nombre))) { lista.push(i); continue }
    for (const o of g.opciones) if (!o.agotado) lista.push({ ...i, id: `${i.id}:${o.id}`, nombre: seUne(o.nombre) ? nombreElegida(i.nombre, o.nombre) : `${i.nombre} (${o.nombre})`, precio: i.precio + o.precio })
  }
  return lista
}

export const presentacionDe = (p, id) => (p.presentaciones?.length ? p.presentaciones.find(x => x.id === id) || p.presentaciones.find(x => !x.agotado) || p.presentaciones[0] : null)

// Se acabó todo lo que se puede escoger (todas las carnes): el plato entero
// queda agotado (igual que el servidor).
export const sinOpciones = p => ((p.presentaciones?.length || 0) > 0 && p.presentaciones.every(x => x.agotado))
  || gruposDe({ ingredientes: (p.ingredientes || []).filter(g => !g.presentaciones?.length) }).some(g => g.opciones.every(o => o.agotado))

// Ingredientes que aplican a la presentación elegida.
export function ingredientesDe(p, presId) {
  const pres = presentacionDe(p, presId)
  return (p.ingredientes || []).filter(g => !g.presentaciones?.length || (pres && g.presentaciones.includes(pres.id)))
}

// sel = { presentacion_id, sin: [ids], extras: [ids], adiciones: [ids de productos], bebida }
export function armar(p, sel = {}, generales = []) {
  const pres = presentacionDe(p, sel.presentacion_id)
  const aplican = ingredientesDe(p, pres?.id)
  const sin = aplican.filter(g => g.tipo === 'quitar' && (sel.sin || []).includes(g.id))
  const extras = aplican.filter(g => g.tipo === 'extra' && g.precio > 0 && (sel.extras || []).includes(g.id))
  const adiciones = generales.filter(g => (sel.adiciones || []).includes(g.id))
  const todas = [...extras, ...adiciones]
  const partes = p.partes_dia && !(sel.plato_dia && !sel.dia) ? partesElegidas(p.partes_dia, sel.dia) : null
  const precio = (partes?.precio || (pres ? pres.precio : p.precio)) + todas.reduce((a, g) => a + g.precio, 0)
  // Una bebida, o varias ya anotadas ("2× Jugo del día + Guandolo").
  const bebida = (p.bebidas || []).length && sel.bebida ? sel.bebida : null
  // Una opción por grupo (sabor…). faltan = grupos sin elegir.
  const grupos = gruposDe(p, pres?.id, sel.sin || [])
  const elegidasOp = grupos.map(g => g.opciones.find(o => (sel.elegidas || []).includes(o.id))).filter(Boolean)
  const faltan = grupos.filter(g => !g.opciones.some(o => (sel.elegidas || []).includes(o.id))).map(g => g.grupo)
  const recargo = elegidasOp.reduce((a, o) => a + o.precio, 0)
  // Menú del día: cuál de los platos de hoy (si hay uno solo, ese).
  const delDia = partes ? [] : p.platos_dia || []
  if (partes) faltan.unshift(...partes.faltan)
  const platoDia = delDia.find(x => x.nombre === sel.plato_dia) || (delDia.length === 1 && !sel.plato_dia ? delDia[0] : null)
  // El seco de ese plato (con carne molida, con res…): si hay uno solo, ese.
  const secos = platoDia?.secos || []
  const seco = secos.find(x => x === sel.seco) || (secos.length === 1 ? secos[0] : null)
  if (secos.length > 1 && !seco) faltan.unshift('el seco')
  if (delDia.length && !platoDia) faltan.unshift('el plato del día')
  const elegidasTodas = [
    ...(partes?.elegidas || []),
    ...(platoDia ? [{ grupo: 'Plato del día', nombre: platoDia.nombre, precio: 0 }] : []),
    ...(seco ? [{ grupo: 'Seco del día', nombre: nombreSeco(seco), precio: 0 }] : []),
    ...elegidasOp.map(o => ({ grupo: (o.grupo || 'Opción').trim(), nombre: nombreElegida(o.grupo, o.nombre), precio: o.precio })),
  ]
  const op = {
    ...(pres && p.presentaciones.length > 1 ? { presentacion: pres.nombre } : {}),
    ...(elegidasTodas.length ? { elegidas: elegidasTodas } : {}),
    ...(sin.length ? { sin: sin.map(g => g.nombre) } : {}),
    ...(todas.length ? { extras: todas.map(g => ({ nombre: g.nombre, precio: g.precio })) } : {}),
    ...(bebida ? { bebida } : {}),
    ...(sel.llevar ? { llevar: true } : {}),
  }
  return {
    dia: partes?.dia || null,
    plato_dia: platoDia?.nombre || null,
    seco,
    bebida,
    llevar: !!sel.llevar,
    precio: precio + recargo,
    elegidas: elegidasOp.map(o => o.id),
    faltan,
    presentacion_id: pres?.id || null,
    sin: sin.map(g => g.id),
    extras: extras.map(g => g.id),
    adiciones: adiciones.map(g => g.id),
    opciones: Object.keys(op).length ? op : null,
  }
}

// Lo que se eligió en un plato ya pedido (la cuenta guarda los nombres), para
// poder cambiarlo: { presentacion_id, sin, extras, adiciones, notas, cantidad }.
export function eleccionDe(item, p, generales = []) {
  const igual = (a, b) => a.toLowerCase() === b.toLowerCase()
  const presentacion_id = item.presentacion_id || null
  const aplican = ingredientesDe(p, presentacion_id)
  const sin = (item.opciones?.sin || []).map(n => aplican.find(g => g.tipo === 'quitar' && igual(g.nombre, n))?.id).filter(Boolean)
  const extras = [], adiciones = []
  for (const e of item.opciones?.extras || []) {
    const propia = aplican.find(g => g.tipo === 'extra' && igual(g.nombre, e.nombre))
    if (propia) extras.push(propia.id)
    else { const g = generales.find(x => igual(x.nombre, e.nombre)); if (g) adiciones.push(g.id) }
  }
  const grupos = gruposDe(p, presentacion_id, sin)
  const elegidas = (item.opciones?.elegidas || []).map(e => {
    const g = grupos.find(x => igual(x.grupo, e.grupo))
    return g?.opciones.find(o => igual(o.nombre, e.nombre) || igual(nombreElegida(g.grupo, o.nombre), e.nombre))?.id
  }).filter(Boolean)
  const plato_dia = (item.opciones?.elegidas || []).find(e => e.grupo === 'Plato del día')?.nombre || null
  const secoTexto = (item.opciones?.elegidas || []).find(e => e.grupo === 'Seco del día')?.nombre || null
  const seco = secoTexto && ((p.platos_dia || []).find(x => x.nombre === plato_dia)?.secos?.find(s => igual(nombreSeco(s), secoTexto)) || secoTexto)
  // Sopa y seco aparte. Lo pedido con la app anterior trae "Plato del día".
  let dia = null
  if (p.partes_dia) {
    const { sopas, secos } = p.partes_dia
    const sopaDia = (item.opciones?.elegidas || []).find(e => e.grupo === 'Sopa del día')?.nombre
    const nombreDe = t => (t === 'Sin seco' ? '' : secos.find(s => igual(nombreSeco(s.nombre), t))?.nombre || t.replace(/^seco con /i, '').replace(/^./, c => c.toUpperCase()))
    dia = { sopa: sopaDia === 'Sin sopa' ? '' : sopaDia || null, seco: secoTexto ? nombreDe(secoTexto) : null }
    if (plato_dia) sopas.some(x => x.nombre === plato_dia) ? (dia.sopa = plato_dia) : (dia.seco = plato_dia)
    return { presentacion_id, dia, plato_dia: null, seco: null, elegidas, sin, extras, adiciones, bebida: item.opciones?.bebida || null, llevar: !!item.opciones?.llevar, puesto: item.puesto || null, notas: item.notas || '', cantidad: item.cantidad }
  }
  return { presentacion_id, plato_dia, seco, elegidas, sin, extras, adiciones, bebida: item.opciones?.bebida || null, llevar: !!item.opciones?.llevar, puesto: item.puesto || null, notas: item.notas || '', cantidad: item.cantidad }
}

// Cómo se llama en la lista: del menú del día se dice lo que pidieron
// ("Sopa de guineo + carne molida") y no "Menú del día" en cada línea.
// → { nombre, opciones } (opciones sin lo que ya dice el nombre).
export function tituloPlato(i) {
  const el = i.opciones?.elegidas || []
  const sopa = el.find(e => e.grupo === 'Sopa del día')?.nombre, seco = el.find(e => e.grupo === 'Seco del día')?.nombre
  if (!sopa && !(seco && !el.some(e => e.grupo === 'Plato del día'))) return { nombre: i.nombre, opciones: i.opciones }
  // Lo pedido antes puede traer "Sin sopa" o "Sin seco".
  const s = sopa === 'Sin sopa' ? null : sopa, c = seco === 'Sin seco' ? null : seco
  const nombre = s && c === secoDe(s) ? `${s} con su seco` : s && c ? `${s} + ${c.replace(/^seco con /i, '')}` : s || c
  return { nombre, opciones: { ...i.opciones, elegidas: el.filter(e => !['Sopa del día', 'Seco del día'].includes(e.grupo)) } }
}

// La jarra para la mesa se anota como una bebida más (igual que el servidor).
export const jarraDe = b => `Jarra de ${b.charAt(0).toLowerCase()}${b.slice(1)}`
export const esJarra = b => /jarra de /i.test(b || '')

// "Media · sin chicharrón · + huevo"
export function textoOpciones(op) {
  if (!op) return ''
  return [
    op.presentacion,
    ...(op.elegidas || []).map(e => e.nombre),
    ...(op.sin || []).map(s => `sin ${s.toLowerCase()}`),
    ...(op.extras || []).map(e => `+ ${e.nombre.toLowerCase()}`),
    op.bebida && `🥤 ${op.bebida.toLowerCase()}`,
    op.llevar && '🥡 para llevar',
  ].filter(Boolean).join(' · ')
}

// Cuántas bebidas dice una etiqueta: "2× Jugo del día + Guandolo" → 3 (la jarra no cuenta).
export const contarBebidas = t => (t ? t.split(' + ').reduce((a, x) => a + (esJarra(x) ? 0 : Number(x.match(/^(\d+)×/)?.[1] || 1)), 0) : 0)

// Si de un plato quitan unidades, se van también sus bebidas (si no, la que
// sobra quedaría sin plato). Las que ya eran de más se conservan.
export function recortarBebidas(etiqueta, antes, ahora) {
  const total = contarBebidas(etiqueta)
  let sobran = total - Math.max(total - (antes - ahora), ahora)
  if (ahora >= antes || sobran <= 0) return etiqueta
  return etiqueta.split(' + ').reverse().map(p => {
    const m = p.match(/^(\d+)×\s*(.+)$/), n = m ? Number(m[1]) : 1, b = m ? m[2] : p
    if (esJarra(b)) return p
    const quita = Math.min(n, sobran)
    sobran -= quita
    return n - quita > 1 ? `${n - quita}× ${b}` : n - quita ? b : null
  }).filter(Boolean).reverse().join(' + ') || null
}

// Cuántas van de cada bebida: { 'Jugo del día': 4, 'Jarra de guandolo': 1 }.
export function bebidasPorNombre(items) {
  const m = {}
  for (const i of items) for (const x of (i.opciones?.bebida || '').split(' + ').filter(Boolean)) {
    const [, n, nombre] = x.match(/^(?:(\d+)× )?(.*)$/)
    m[nombre] = (m[nombre] || 0) + Number(n || 1)
  }
  return m
}

export const JUGO_EXTRA = 'Jugo extra', JARRA_EXTRA = 'Jarra extra'
export const esBebidaExtra = i => !i.menu_item_id && [JUGO_EXTRA, JARRA_EXTRA].includes(i.nombre)
// OJO: igual que backend/src/helpers/bebidaExtra.js.
// Bebidas anotadas después del pedido (adicionales) de un plato, sin pasar de
// las que tiene: [{ nombre: 'Guandolo', n: 2, gratis: 0 }]. gratis = no se cobran.
export function adicionalesDe(i) {
  const van = bebidasPorNombre([i])
  return Object.entries(i.opciones?.adicionales || {}).map(([nombre, a]) => {
    const n = nombre === 'Jugo extra' ? a.n : Math.min(a.n, van[nombre] || 0)
    return { nombre, n, gratis: Math.min(a.gratis || 0, n) }
  }).filter(a => a.n > 0)
}
// Cuántos jugos y jarras adicionales se cobran.
export function porCobrar(items) {
  const r = { jugos: 0, jarras: 0 }
  for (const i of items) for (const a of adicionalesDe(i)) r[/jarra de /i.test(a.nombre) ? 'jarras' : 'jugos'] += a.n - a.gratis
  return r
}

// Dos líneas iguales (mismo plato, misma forma, mismas notas y puesto) se suman.
export const claveLinea = l => JSON.stringify([l.menu_item_id, l.dia ? [l.dia.sopa, l.dia.seco] : null, l.plato_dia || null, l.seco || null, l.presentacion_id || null, [...(l.elegidas || [])].sort(), [...(l.sin || [])].sort(), [...(l.extras || [])].sort(), [...(l.adiciones || [])].sort(), l.bebida || null, l.notas || '', l.puesto || null, !!(l.llevar || l.opciones?.llevar)])

// De la descripción de la carta salen los ingredientes que se pueden quitar.
export function ingredientesDeTexto(t) {
  return String(t || '').split(/,|\sy\s|\scon\s|\+|\n/).map(s => s.trim().replace(/\.$/, ''))
    .filter(s => s.length > 1 && s.length < 40).map(s => s.charAt(0).toUpperCase() + s.slice(1))
}
