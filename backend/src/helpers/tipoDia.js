// Sopa o seco. Lo que escogieron al guardar el plato manda; si nunca lo
// escogieron, se supone por el nombre.
const SOPA = /^(sopa|sancocho|ajiaco|mondongo|caldo|crema|consom[eé]|cuchuco|changua|mute|mazamorra|cazuela)/i;
const TIPOS = ['sopa', 'seco'];
const tipoDia = (nombre, tipo) => (TIPOS.includes(tipo) ? tipo : SOPA.test(String(nombre || '').trim()) ? 'sopa' : 'seco');
module.exports = { tipoDia, TIPOS };
