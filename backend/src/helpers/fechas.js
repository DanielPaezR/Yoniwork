// Colombia es UTC-5 todo el año (sin horario de verano). El servidor de
// Railway corre en UTC, así que "hoy" y "este mes" se calculan con el
// offset fijo para que coincidan con el día real del negocio.
const OFFSET_MIN = -300;
const ZONA = 'America/Bogota';

function ahoraColombia() {
  return new Date(Date.now() + OFFSET_MIN * 60000);
}

// 'YYYY-MM-DD' del día de hoy en Colombia
function hoyColombia() {
  return ahoraColombia().toISOString().slice(0, 10);
}

// Primer día del mes en Colombia ('YYYY-MM-01')
function inicioMesColombia() {
  return hoyColombia().slice(0, 8) + '01';
}

module.exports = { ZONA, ahoraColombia, hoyColombia, inicioMesColombia };
