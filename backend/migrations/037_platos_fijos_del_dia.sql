-- Platos de la carta que van todos los días con los botones del menú del día
-- (con su propio precio). Se marcan al cambiar el plato en Menú y mesas.
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS fijo_dia BOOLEAN NOT NULL DEFAULT false;

UPDATE menu_items i SET fijo_dia = true
FROM negocios n
WHERE n.id = i.negocio_id AND n.tipo <> 'discoteca' AND i.activo
  AND i.nombre ~* '^[[:space:]]*sopa.*fr[ií]jol';
