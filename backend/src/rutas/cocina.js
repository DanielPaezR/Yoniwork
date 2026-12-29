// Pantalla de cocina: se abre con el enlace secreto del negocio (sin usuario
// ni clave) en cualquier celular, tableta o televisor. Muestra las comandas
// con letra grande y las cocineras marcan "Listo"; al mesero le llega el aviso.
const express = require('express');
const { pool } = require('../db');
const { avisar } = require('../helpers/notificaciones');

const r = express.Router();

async function negocioPorToken(token) {
  if (typeof token !== 'string') return null;
  // Sirve el enlace largo de antes (/k/…) o el código corto (/c/abc234).
  const largo = /^[0-9a-f]{16,40}$/i.test(token);
  if (!largo && !/^[a-z0-9]{4,12}$/i.test(token)) return null;
  const { rows: [n] } = await pool.query(
    `SELECT id, nombre, color, tipo FROM negocios WHERE ${largo ? 'cocina_token = $1' : 'cocina_codigo = lower($1)'} AND activo`, [token]);
  return n || null;
}

// Gaseosas, cervezas, agua… (categorías de barra) y las adiciones que se toman.
// En el restaurante la cocina también las ve, en la sección de bebidas; en la
// discoteca las saca la barra.
const ES_BEBIDA = `(COALESCE(mc.destino, 'cocina') = 'barra' OR (COALESCE(mc.adiciones, false) AND mi.nombre ~* '^(chocolate|caf[eé]|tinto|arom[aá]tica|aguapanela|jugo|gaseosa|agua |t[eé] |vaso de leche|milo)'))`;
const MINUTOS_SOLO_BEBIDAS = 20;
const DE_COCINA = `COALESCE(mc.destino, 'cocina') = 'cocina'`;

r.get('/cocina/:token', async (req, res) => {
  const n = await negocioPorToken(req.params.token);
  if (!n) return res.status(404).json({ error: 'Este enlace de cocina ya no sirve. Pide el nuevo.' });
  // Lo pendiente. Lo que el mesero ya entregó se sigue mandando mientras a
  // esa comanda le falte algo: la pantalla no lo muestra, pero lo usa para la
  // barra de avance y para no sonar como si hubieran cambiado el pedido.
  const { rows } = await pool.query(
    `SELECT i.id, i.nombre, ${ES_BEBIDA} AS es_bebida, i.cantidad, i.notas, i.opciones, i.puesto, CASE WHEN i.estado = 'entregado' THEN 'listo' ELSE i.estado END AS estado, i.listo_en, i.creado_en, i.origen, i.cambiado_en, i.cambio, i.anulado_en,
            i.cuenta_id, kr.id AS comanda_id, kr.numero, kr.creado_en AS comanda_en, k.adicional_de IS NOT NULL AS adicional,
            m.nombre AS mesa, z.nombre AS zona, c.nombre AS cuenta_nombre, c.tipo AS cuenta_tipo, c.para_llevar, c.entrega, c.para_cuando
     FROM cuenta_items i
     JOIN cuentas_mesa c ON c.id = i.cuenta_id
     JOIN turnos_caja t ON t.id = c.turno_caja_id AND t.estado = 'abierto'
     LEFT JOIN comandas k ON k.id = i.comanda_id
     LEFT JOIN comandas kr ON kr.id = COALESCE(k.adicional_de, k.id) -- la tarjeta: el pedido con sus adicionales
     LEFT JOIN menu_items mi ON mi.id = i.menu_item_id
     LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
     LEFT JOIN mesas m ON m.id = c.mesa_id
     LEFT JOIN zonas z ON z.id = m.zona_id
     WHERE c.negocio_id = $1 AND c.estado <> 'anulada' AND i.menu_item_id IS NOT NULL AND (${DE_COCINA} OR $2)
       AND (i.estado = 'pendiente'
            OR (i.estado IN ('listo', 'entregado') AND EXISTS (
              SELECT 1 FROM cuenta_items f LEFT JOIN comandas kf ON kf.id = f.comanda_id WHERE f.cuenta_id = i.cuenta_id AND COALESCE(kf.adicional_de, kf.id) IS NOT DISTINCT FROM kr.id AND f.estado = 'pendiente'))
            -- Lo que el personal quitó mientras estaba en la cocina se ve tachado 2 minutos, para que
            -- dejen de prepararlo, y desaparece.
            OR (i.estado = 'anulado' AND NOT ${ES_BEBIDA} AND i.anulado_en > now() - interval '2 minutes'))
     ORDER BY COALESCE(kr.orden, extract(epoch FROM COALESCE(kr.creado_en, i.creado_en))), kr.id, k.adicional_de IS NOT NULL, i.id`, [n.id, n.tipo !== 'discoteca']);
  // Agrupar por comanda (lo viejo sin comanda, por cuenta).
  const grupos = new Map();
  for (const i of rows) {
    const clave = i.comanda_id ? `k${i.comanda_id}` : `c${i.cuenta_id}`;
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        clave, comanda_id: i.comanda_id, numero: i.numero, cuenta_id: i.cuenta_id,
        mesa: i.mesa, zona: i.zona, nombre: i.cuenta_nombre, domicilio: i.cuenta_tipo === 'domicilio', origen: i.origen,
        para_llevar: i.para_llevar || i.cuenta_tipo === 'domicilio', recogen: i.cuenta_tipo === 'domicilio' && i.entrega === 'recoger',
        para_cuando: i.para_cuando && i.para_cuando !== 'Lo antes posible' ? i.para_cuando : null,
        creado_en: i.comanda_en || i.creado_en, items: [],
      });
    }
    const { comanda_id, numero, comanda_en, mesa, zona, cuenta_nombre, cuenta_tipo, cuenta_id, para_llevar, entrega, para_cuando, ...item } = i;
    grupos.get(clave).items.push(item);
  }
  // El pedido sale de la pantalla cuando salen sus platos, aunque nadie haya
  // marcado las gaseosas. Si es de solo bebidas, se va al entregarlas o a los 20 minutos.
  const sigue = g => {
    const platos = g.items.filter(i => !i.es_bebida);
    if (platos.length) return platos.some(i => i.estado === 'pendiente' || i.estado === 'anulado');
    return g.items.some(i => i.estado === 'pendiente' && Date.now() - new Date(i.creado_en) < MINUTOS_SOLO_BEBIDAS * 60000);
  };
  const comandas = [...grupos.values()].filter(sigue).map(g => {
    const vivos = g.items.filter(i => i.estado !== 'anulado');
    return { ...g, cancelada: !vivos.length, listo: vivos.length > 0 && vivos.every(i => i.estado === 'listo') };
  });
  res.set('Cache-Control', 'no-store').json({ negocio: { nombre: n.nombre, color: n.color }, ahora: new Date().toISOString(), comandas });
});

async function avisarListo(negocioId, cuentaId, numero) {
  const { rows: [c] } = await pool.query(
    `SELECT m.nombre AS mesa, c.nombre, c.tipo, c.client_uuid, c.id FROM cuentas_mesa c LEFT JOIN mesas m ON m.id = c.mesa_id WHERE c.id = $1`, [cuentaId]);
  if (!c) return;
  const quien = c.tipo === 'domicilio' ? `🛵 Domicilio ${c.nombre || ''}`.trim() : c.mesa ? `Mesa ${c.mesa}` : c.nombre || 'Pedido';
  avisar({ negocio: negocioId, admins: false }, {
    titulo: `🍽️ ${quien}: listo para llevar`,
    cuerpo: numero ? `Comanda #${numero}` : 'Ya salió de la cocina',
    url: `/caja/cuenta/${c.client_uuid || c.id}?negocio=${negocioId}`,
    etiqueta: `listo-${cuentaId}`, urgente: true, ttl: 1800,
  });
}

// Marcar un plato listo (o devolverlo a pendiente si fue sin querer).
r.post('/cocina/:token/items/:id', async (req, res) => {
  const n = await negocioPorToken(req.params.token);
  if (!n) return res.status(404).json({ error: 'Enlace inválido' });
  const listo = req.body.estado !== 'pendiente';
  const { rows: [i] } = await pool.query(
    `UPDATE cuenta_items i SET estado = $3::varchar, listo_en = CASE WHEN $3::varchar = 'listo' THEN now() ELSE NULL END
     FROM cuentas_mesa c WHERE c.id = i.cuenta_id AND c.negocio_id = $2 AND i.id = $1 AND i.estado IN ('pendiente', 'listo')
     RETURNING i.cuenta_id, i.comanda_id`, [Number(req.params.id) || 0, n.id, listo ? 'listo' : 'pendiente']);
  if (!i) return res.status(404).json({ error: 'Ese plato ya no está' });
  if (listo) {
    // Si con este quedó toda la comanda lista, se avisa al mesero.
    const { rows: [f] } = await pool.query(
      `SELECT k.numero, COUNT(*) FILTER (WHERE x.estado = 'pendiente' AND ${DE_COCINA})::int AS faltan
       FROM cuenta_items x LEFT JOIN comandas k ON k.id = x.comanda_id
       LEFT JOIN menu_items mi ON mi.id = x.menu_item_id LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
       WHERE x.cuenta_id = $1 AND x.comanda_id IS NOT DISTINCT FROM $2 GROUP BY k.numero`, [i.cuenta_id, i.comanda_id]);
    if (f && f.faltan === 0) avisarListo(n.id, i.cuenta_id, f.numero).catch(() => {});
  }
  res.json({ ok: true });
});

// Toda la comanda lista de un toque. clave = k<id de comanda> o c<id de cuenta>.
r.post('/cocina/:token/comandas/:clave/listo', async (req, res) => {
  const n = await negocioPorToken(req.params.token);
  if (!n) return res.status(404).json({ error: 'Enlace inválido' });
  const m = /^([kc])(\d+)$/.exec(req.params.clave);
  if (!m) return res.status(400).json({ error: 'Comanda inválida' });
  const { rows } = await pool.query(
    `UPDATE cuenta_items i SET estado = 'listo', listo_en = now()
     FROM cuentas_mesa c, menu_items mi LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
     WHERE c.id = i.cuenta_id AND mi.id = i.menu_item_id AND c.negocio_id = $1 AND i.estado = 'pendiente' AND ${DE_COCINA}
       AND ${m[1] === 'k' ? 'i.comanda_id IN (SELECT id FROM comandas WHERE id = $2 OR adicional_de = $2)' : 'i.cuenta_id = $2 AND i.comanda_id IS NULL'}
     RETURNING i.cuenta_id`, [n.id, Number(m[2])]);
  if (rows[0]) {
    const { rows: [k] } = m[1] === 'k' ? await pool.query('SELECT numero FROM comandas WHERE id = $1', [Number(m[2])]) : { rows: [] };
    avisarListo(n.id, rows[0].cuenta_id, k?.numero).catch(() => {});
  }
  res.json({ listos: rows.length });
});

module.exports = r;
