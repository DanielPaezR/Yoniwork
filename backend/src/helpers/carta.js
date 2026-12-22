// Diseño de la carta pública de cada negocio: portada, logo, horario, redes…
const CAMPOS = {
  eslogan: 120, horario: 120, direccion: 140, telefono: 30, whatsapp: 20,
  instagram: 60, facebook: 80, mensaje: 200, tema: 20,
  domicilio_zona: 120, domicilio_tiempo: 40,
};
const TEMAS = ['mirador', 'noche', 'claro'];

// Lo que se guarda de lo que manda la página de diseño.
function limpiarCarta(body) {
  const c = {};
  for (const [k, max] of Object.entries(CAMPOS)) {
    if (typeof body?.[k] === 'string' && body[k].trim()) c[k] = body[k].trim().slice(0, max);
  }
  if (c.whatsapp) c.whatsapp = c.whatsapp.replace(/\D/g, '');
  if (c.instagram) c.instagram = c.instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/.*$/, '');
  if (!TEMAS.includes(c.tema)) delete c.tema;
  // Costo del domicilio (pesos). 0 o vacío = gratis.
  const costo = Math.round(Number(String(body?.domicilio_costo ?? '').replace(/\D/g, '')) || 0);
  if (costo > 0) c.domicilio_costo = Math.min(costo, 200000);
  return c;
}

// Diseño listo para la carta: datos + direcciones de portada y logo.
async function disenoCarta(db, negocioId) {
  const { rows: [n] } = await db.query(
    `SELECT n.id, n.tipo, n.carta, n.carta_token, n.juegos_activos,
       (SELECT floor(extract(epoch FROM actualizado_en))::bigint FROM negocio_imagenes WHERE negocio_id = n.id AND tipo = 'portada') AS portada,
       (SELECT floor(extract(epoch FROM actualizado_en))::bigint FROM negocio_imagenes WHERE negocio_id = n.id AND tipo = 'logo') AS logo
     FROM negocios n WHERE n.id = $1`, [negocioId]);
  if (!n) return null;
  return {
    ...n.carta,
    tema: n.carta?.tema || (n.tipo === 'discoteca' ? 'noche' : 'mirador'),
    portada_url: n.portada ? `/api/publico/imagen/${n.id}/portada?v=${n.portada}` : null,
    logo_url: n.logo ? `/api/publico/imagen/${n.id}/logo?v=${n.logo}` : null,
    carta_token: n.carta_token,
    juegos: n.juegos_activos !== false,
  };
}

module.exports = { limpiarCarta, disenoCarta, TEMAS };
