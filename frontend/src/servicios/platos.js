// Presentaciones e ingredientes de un plato: lo mismo que calcula el
// servidor (helpers/platos.js), para mostrar el precio al instante y sin señal.

export const tieneOpciones = p => (p.presentaciones?.length || 0) > 1 || (p.ingredientes?.length || 0) > 0

export const presentacionDe = (p, id) => (p.presentaciones?.length ? p.presentaciones.find(x => x.id === id) || p.presentaciones[0] : null)

// Ingredientes que aplican a la presentación elegida.
export function ingredientesDe(p, presId) {
  const pres = presentacionDe(p, presId)
  return (p.ingredientes || []).filter(g => !g.presentaciones?.length || (pres && g.presentaciones.includes(pres.id)))
}

// sel = { presentacion_id, sin: [ids], extras: [ids] }
export function armar(p, sel = {}) {
  const pres = presentacionDe(p, sel.presentacion_id)
  const aplican = ingredientesDe(p, pres?.id)
  const sin = aplican.filter(g => g.tipo === 'quitar' && (sel.sin || []).includes(g.id))
  const extras = aplican.filter(g => g.tipo === 'extra' && (sel.extras || []).includes(g.id))
  const precio = (pres ? pres.precio : p.precio) + extras.reduce((a, g) => a + g.precio, 0)
  const op = {
    ...(pres && p.presentaciones.length > 1 ? { presentacion: pres.nombre } : {}),
    ...(sin.length ? { sin: sin.map(g => g.nombre) } : {}),
    ...(extras.length ? { extras: extras.map(g => ({ nombre: g.nombre, precio: g.precio })) } : {}),
  }
  return {
    precio,
    presentacion_id: pres?.id || null,
    sin: sin.map(g => g.id),
    extras: extras.map(g => g.id),
    opciones: Object.keys(op).length ? op : null,
  }
}

// "Media · sin chicharrón · + huevo"
export function textoOpciones(op) {
  if (!op) return ''
  return [
    op.presentacion,
    ...(op.sin || []).map(s => `sin ${s.toLowerCase()}`),
    ...(op.extras || []).map(e => `+ ${e.nombre.toLowerCase()}`),
  ].filter(Boolean).join(' · ')
}

// Dos líneas iguales (mismo plato, misma forma, mismas notas y puesto) se suman.
export const claveLinea = l => JSON.stringify([l.menu_item_id, l.presentacion_id || null, [...(l.sin || [])].sort(), [...(l.extras || [])].sort(), l.notas || '', l.puesto || null])

// De la descripción de la carta salen los ingredientes que se pueden quitar.
export function ingredientesDeTexto(t) {
  return String(t || '').split(/,|\sy\s|\scon\s|\+|\n/).map(s => s.trim().replace(/\.$/, ''))
    .filter(s => s.length > 1 && s.length < 40).map(s => s.charAt(0).toUpperCase() + s.slice(1))
}
