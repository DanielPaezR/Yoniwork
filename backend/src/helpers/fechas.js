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

// ---- Aritmética de días sobre 'YYYY-MM-DD' (sin zona horaria) ----
const DIA_MS = 86400000;
const aFecha = s => new Date(String(s).slice(0, 10) + 'T00:00:00Z');
const iso = d => d.toISOString().slice(0, 10);
const masDias = (s, n) => iso(new Date(aFecha(s).getTime() + n * DIA_MS));
const diaSemana = s => ((aFecha(s).getUTCDay() + 6) % 7) + 1; // 1 = lunes … 7 = domingo
const lunesDe = s => masDias(s, 1 - diaSemana(s));
const finDeMes = s => { const d = aFecha(s); return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))); };
const diasEntre = (a, b) => Math.round((aFecha(b) - aFecha(a)) / DIA_MS);
const esFecha = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(aFecha(s));

Object.assign(module.exports, { masDias, diaSemana, lunesDe, finDeMes, diasEntre, esFecha });
