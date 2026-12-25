-- El calentado tradicional trae huevo con cualquier carne ("Con huevo" es el
-- que va sin carne): siempre se pregunta si va con aliños o normal.
CREATE TEMP TABLE calentado ON COMMIT DROP AS
  SELECT mi.id FROM menu_items mi JOIN negocios n ON n.id = mi.negocio_id AND n.tipo = 'restaurante'
   WHERE mi.activo AND mi.nombre ~* '^\s*calenta(d)?o\M.*tradicional';

SELECT poner_huevo(id) FROM calentado;
-- presentaciones NULL = aplica a todas.
UPDATE menu_ingredientes SET presentaciones = NULL
 WHERE item_id IN (SELECT id FROM calentado) AND activo AND tipo = 'opcion' AND grupo ~* '^\s*huevos?\M';

-- Que en la carta se lea que trae huevo.
UPDATE menu_items SET descripcion = regexp_replace(descripcion, '^\s*(calenta(d)?o)\s*,', '\1, huevo,', 'i')
 WHERE id IN (SELECT id FROM calentado) AND descripcion !~* '\mhuevos?\M';
