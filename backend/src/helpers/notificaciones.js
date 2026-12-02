// Notificaciones al celular (Web Push). Funcionan aunque la app esté
// cerrada: en Android con Chrome y en iPhone si la app está instalada en la
// pantalla de inicio (iOS 16.4 o más nuevo).
//
// Las llaves VAPID se crean solas la primera vez y se guardan en la base
// (tabla ajustes). Si se quieren fijar a mano: VAPID_PUBLIC_KEY y
// VAPID_PRIVATE_KEY.
const webpush = require('web-push');
const { pool } = require('../db');

let llavesListas = null;

function llavePublica() {
  if (llavesListas) return llavesListas;
  llavesListas = (async () => {
    let publica = process.env.VAPID_PUBLIC_KEY;
    let privada = process.env.VAPID_PRIVATE_KEY;
    if (!publica || !privada) {
      const leer = async () => (await pool.query(`SELECT valor FROM ajustes WHERE clave = 'vapid'`)).rows[0];
      let fila = await leer();
      if (!fila) {
        const nuevas = webpush.generateVAPIDKeys();
        // Si dos procesos arrancan a la vez, gana el primero y ambos leen la misma.
        await pool.query(`INSERT INTO ajustes (clave, valor) VALUES ('vapid', $1) ON CONFLICT (clave) DO NOTHING`, [JSON.stringify(nuevas)]);
        fila = await leer();
      }
      ({ publicKey: publica, privateKey: privada } = JSON.parse(fila.valor));
    }
    const dominio = process.env.RAILWAY_PUBLIC_DOMAIN;
    const asunto = process.env.VAPID_SUBJECT || (dominio ? `https://${dominio}` : 'mailto:avisos@yoniwork.app');
    webpush.setVapidDetails(asunto, publica, privada);
    return publica;
  })().catch(e => { llavesListas = null; throw e; });
  return llavesListas;
}

// A quién: { usuarios: [ids] } | { admins: true } | { negocio: id } (sus
// encargados) — se pueden combinar.
async function suscripcionesDe({ usuarios = [], admins = false, negocio = null }) {
  const { rows } = await pool.query(
    `SELECT s.* FROM push_suscripciones s JOIN usuarios u ON u.id = s.usuario_id AND u.activo
     WHERE s.usuario_id = ANY($1::int[]) OR ($2 AND u.rol = 'admin') OR (u.rol <> 'admin' AND u.negocio_id = $3)`,
    [usuarios, admins, negocio]);
  return rows;
}

// mensaje = { titulo, cuerpo, url, etiqueta }
// etiqueta: los avisos con la misma etiqueta se reemplazan en el celular.
async function enviar(destino, mensaje) {
  await llavePublica();
  const subs = await suscripcionesDe(destino);
  const datos = JSON.stringify({
    titulo: mensaje.titulo,
    cuerpo: mensaje.cuerpo || '',
    url: mensaje.url || '/',
    etiqueta: mensaje.etiqueta || undefined,
  });
  let enviados = 0;
  await Promise.all(subs.map(async s => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, datos,
        { TTL: mensaje.ttl || 6 * 3600, urgency: mensaje.urgente ? 'high' : 'normal' });
      enviados++;
      await pool.query('UPDATE push_suscripciones SET ultimo_envio = now() WHERE id = $1', [s.id]);
    } catch (e) {
      // 404/410: el celular quitó el permiso o desinstaló la app.
      if (e.statusCode === 404 || e.statusCode === 410) {
        await pool.query('DELETE FROM push_suscripciones WHERE id = $1', [s.id]);
      } else {
        console.error('Notificación no enviada:', e.statusCode || '', e.body || e.message);
      }
    }
  }));
  return { suscripciones: subs.length, enviados };
}

// Para usar dentro de una ruta sin hacer esperar a quien la llamó.
function avisar(destino, mensaje) {
  if (process.env.NOTIFICACIONES === 'no') return;
  setImmediate(() => enviar(destino, mensaje).catch(e => console.error('Aviso fallido:', e.message)));
}

// Marca un aviso programado como enviado; devuelve false si ya se había enviado.
async function unaVez(clave) {
  const { rowCount } = await pool.query(
    'INSERT INTO avisos_enviados (clave) VALUES ($1) ON CONFLICT (clave) DO NOTHING', [clave.slice(0, 120)]);
  return rowCount === 1;
}

module.exports = { llavePublica, enviar, avisar, unaVez };
