// Sopa o seco. Lo que escogieron al guardar el plato manda; si nunca lo
// escogieron, se supone por el nombre.
const SOPA = /^(sopa|sancocho|ajiaco|mondongo|caldo|crema|consom[eé]|cuchuco|changua|mute|mazamorra|cazuela)/i;
const TIPOS = ['sopa', 'seco'];
// En la lista del menú del día también hay menús completos (sopa con su seco).
const TIPOS_LISTA = [...TIPOS, 'menu'];
const tipoDia = (nombre, tipo) => (TIPOS_LISTA.includes(tipo) ? tipo : SOPA.test(String(nombre || '').trim()) ? 'sopa' : 'seco');
module.exports = { tipoDia, TIPOS, TIPOS_LISTA };
