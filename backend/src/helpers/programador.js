// Avisos programados: revisa cada 5 minutos si toca mandar alguno.
// - 8 a. m.: resumen del día para Yoni (pagos, proveedores…).
// - Lunes 8 a. m.: cómo le fue la semana que pasó.
// - 4 p. m.: reservas del día para el encargado del negocio.
// - Caja abierta hace más de 16 horas: a Yoni y al encargado.
// - Agenda: recordatorio de cada compromiso el tiempo antes que se eligió.
// avisos_enviados evita repetirlos aunque el servidor se reinicie.
const { pool } = require('../db');
const { enviar, unaVez } = require('./notificaciones');
const { resumenSemana } = require('./estadisticas');

const CADA_MS = 5 * 60000;
const EMOJI_AGENDA = { reunion: '🤝', evento: '🎉', pago: '💸', pendiente: '✅', otro: '📌' };
const horaBonita = h => { const [a, m] = h.split(':').map(Number); return `${a % 12 || 12}:${String(m).padStart(2, '0')} ${a < 12 ? 'a. m.' : 'p. m.'}`; };
function cuandoEs(c) {
  if (!c.hora) return 'Hoy';
  const min = Math.round(c.faltan / 60);
  if (min <= 1) return 'Ahora';
  if (min < 60) return `En ${min} min`;
  if (min < 24 * 60) { const h = Math.round(min / 60); return `En ${h} hora${h === 1 ? '' : 's'}`; }
  const d = Math.round(min / 1440); return d === 1 ? 'Mañana' : `En ${d} días`;
}

async function revisar() {
  const { avisosPara, diaNegocio } = require('../rutas/inicio');
  const ahora = new Date(Date.now() - 5 * 3600000);
  const hora = ahora.getUTCHours();
  const fecha = ahora.toISOString().slice(0, 10);
  const { rows: [hay] } = await pool.query('SELECT COUNT(*)::int AS n FROM push_suscripciones');
  if (!hay.n) return;

  if (hora >= 8 && hora < 12) {
    const { rows: admins } = await pool.query(
      `SELECT DISTINCT u.id, u.rol, u.negocio_id, u.nombre FROM usuarios u JOIN push_suscripciones s ON s.usuario_id = u.id
       WHERE u.activo AND u.rol = 'admin'`);
    if (ahora.getUTCDay() === 1 && admins.length && (await unaVez(`semana-${fecha}`))) {
      const semana = await resumenSemana(pool, fecha);
      if (semana) await enviar({ usuarios: admins.map(u => u.id) }, { ...semana, etiqueta: 'semana', ttl: 12 * 3600 });
    }
    for (const u of admins) {
      if (!(await unaVez(`resumen-${fecha}-${u.id}`))) continue;
      const avisos = await avisosPara(u);
      if (!avisos.length) continue;
      const urgentes = avisos.filter(a => a.nivel === 'rojo').length;
      await enviar({ usuarios: [u.id] }, {
        titulo: `Buenos días ☀️ · ${avisos.length} cosa${avisos.length === 1 ? '' : 's'} para hoy${urgentes ? ` (${urgentes} urgente${urgentes === 1 ? '' : 's'})` : ''}`,
        cuerpo: avisos.slice(0, 4).map(a => '• ' + a.titulo).join('\n'),
        url: '/avisos', etiqueta: 'resumen', ttl: 4 * 3600,
      });
    }
  }

  if (hora >= 16 && hora < 22) {
    const { rows } = await pool.query(
      `SELECT r.negocio_id, n.nombre, COUNT(*)::int AS cantidad, COALESCE(SUM(r.personas), 0)::int AS personas,
              COUNT(*) FILTER (WHERE r.estado = 'pendiente')::int AS pendientes
       FROM reservas r JOIN negocios n ON n.id = r.negocio_id
       WHERE r.fecha = $1 AND r.estado IN ('pendiente', 'confirmada') GROUP BY 1, 2`, [diaNegocio()]);
    for (const x of rows) {
      if (!(await unaVez(`reservas-${fecha}-${x.negocio_id}`))) continue;
      await enviar({ negocio: x.negocio_id }, {
        titulo: `Hoy hay ${x.cantidad} reserva${x.cantidad === 1 ? '' : 's'} en ${x.nombre}`,
        cuerpo: `${x.personas} personas${x.pendientes ? ` · ${x.pendientes} sin confirmar` : ''}`,
        url: '/reservas', etiqueta: 'reservas',
      });
    }
  }

  // Recordatorios de la agenda: N minutos antes (los de todo el día, a las 8 a. m.).
  const { rows: recordar } = await pool.query(
    `SELECT c.id, c.usuario_id, c.tipo, c.titulo, c.lugar, c.recordar_min, to_char(c.fecha, 'YYYY-MM-DD') AS fecha,
            to_char(c.hora_inicio, 'HH24:MI') AS hora, c.monto::float AS monto,
            EXTRACT(EPOCH FROM ((c.fecha + COALESCE(c.hora_inicio, '08:00')) AT TIME ZONE 'America/Bogota') - now())::int AS faltan
     FROM compromisos c
     WHERE c.activo AND NOT c.hecho AND c.recordar_min IS NOT NULL
       AND c.fecha BETWEEN CURRENT_DATE - 1 AND CURRENT_DATE + 8
       AND ((c.fecha + COALESCE(c.hora_inicio, '08:00')) AT TIME ZONE 'America/Bogota') - make_interval(mins => c.recordar_min) <= now()
       AND ((c.fecha + COALESCE(c.hora_inicio, '08:00')) AT TIME ZONE 'America/Bogota') > now() - interval '15 minutes'`);
  for (const c of recordar) {
    if (!(await unaVez(`agenda-${c.id}-${c.fecha}-${c.hora || 'dia'}-${c.recordar_min}`))) continue;
    await enviar({ usuarios: [c.usuario_id] }, {
      titulo: `${EMOJI_AGENDA[c.tipo] || '📌'} ${cuandoEs(c)}: ${c.titulo}`,
      cuerpo: [c.hora && horaBonita(c.hora), c.lugar, c.monto && '$' + Math.round(c.monto).toLocaleString('es-CO')].filter(Boolean).join(' · ') || 'Toca para ver tu agenda',
      url: `/agenda?fecha=${c.fecha}`, etiqueta: `agenda-${c.id}`, urgente: true,
    });
  }

  const { rows: olvidadas } = await pool.query(
    `SELECT t.id, t.negocio_id, n.nombre FROM turnos_caja t JOIN negocios n ON n.id = t.negocio_id
     WHERE t.estado = 'abierto' AND t.abierto_en < now() - interval '16 hours'`);
  for (const t of olvidadas) {
    if (!(await unaVez(`caja-olvidada-${t.id}`))) continue;
    await enviar({ admins: true, negocio: t.negocio_id }, {
      titulo: `${t.nombre}: la caja sigue abierta`,
      cuerpo: 'Se abrió hace más de 16 horas. Ciérrala para poder abrir la de hoy.', url: '/caja', etiqueta: `caja-${t.negocio_id}`,
    });
  }
}

function iniciarProgramador() {
  if (process.env.NOTIFICACIONES === 'no') return;
  const correr = () => revisar().catch(e => console.error('Avisos programados:', e.message));
  setTimeout(correr, 30000);
  setInterval(correr, CADA_MS).unref();
}

module.exports = { iniciarProgramador, revisar };
