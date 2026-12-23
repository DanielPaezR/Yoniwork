-- Con aliños o normal se pregunta solo en los desayunos (y en el huevo que se
-- vende como adición). Sale de los almuerzos y de lo demás de la carta.
CREATE OR REPLACE FUNCTION poner_huevo(p_item INT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
DECLARE
  plato RECORD;
  quitar RECORD;
  en INT[];
BEGIN
  SELECT mi.nombre, COALESCE(mi.descripcion, '') AS descripcion INTO plato
    FROM menu_items mi JOIN negocios n ON n.id = mi.negocio_id AND n.tipo = 'restaurante'
    LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
   WHERE mi.id = p_item AND mi.activo AND (mc.nombre ~* 'desayuno' OR mc.adiciones);
  -- Los pericos ya son con aliños.
  IF NOT FOUND OR plato.nombre ~* 'perico' THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM menu_ingredientes WHERE item_id = p_item AND tipo = 'opcion' AND nombre ~* 'aliño') THEN RETURN false; END IF;

  -- "Huevo adicional" con precio aparte: se vuelve dos, uno de cada forma.
  INSERT INTO menu_ingredientes (item_id, nombre, tipo, precio, presentaciones, orden)
  SELECT item_id, left(nombre, 48) || ' con aliños', 'extra', precio, presentaciones, orden
    FROM menu_ingredientes WHERE item_id = p_item AND activo AND tipo = 'extra' AND nombre ~* '\mhuevos?\M' AND nombre !~* 'aliño|normal';
  UPDATE menu_ingredientes SET nombre = left(nombre, 53) || ' normal'
   WHERE item_id = p_item AND activo AND tipo = 'extra' AND nombre ~* '\mhuevos?\M' AND nombre !~* 'aliño|normal';

  SELECT nombre, presentaciones INTO quitar FROM menu_ingredientes
   WHERE item_id = p_item AND activo AND tipo = 'quitar' AND nombre ~* '\mhuevos?\M' AND nombre !~* 'aliño' ORDER BY orden LIMIT 1;
  -- Si el huevo viene solo en una presentación ("Con huevo"), se pregunta en esa.
  SELECT array_agg(id) INTO en FROM menu_presentaciones WHERE item_id = p_item AND activo AND nombre ~* '\mhuevos?\M';
  IF quitar.nombre IS NOT NULL THEN en := quitar.presentaciones;
  ELSIF en IS NULL AND plato.nombre || ' ' || plato.descripcion !~* '\mhuevos?\M' THEN RETURN false;
  END IF;

  -- El grupo se llama igual que el ingrediente: si quitan el huevo, no se pregunta.
  INSERT INTO menu_ingredientes (item_id, nombre, tipo, precio, presentaciones, orden, grupo)
  SELECT p_item, o.nombre, 'opcion', 0, en, o.n, COALESCE(quitar.nombre, 'Huevo')
    FROM (VALUES (1, 'Con aliños'), (2, 'Normal')) AS o(n, nombre);
  RETURN true;
END $$;

CREATE TEMP TABLE otros ON COMMIT DROP AS
  SELECT mi.id FROM menu_items mi JOIN negocios n ON n.id = mi.negocio_id AND n.tipo = 'restaurante'
    LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
   WHERE COALESCE(mc.nombre, '') !~* 'desayuno' AND NOT COALESCE(mc.adiciones, false);

UPDATE menu_ingredientes SET activo = false
 WHERE item_id IN (SELECT id FROM otros) AND activo AND tipo = 'opcion'
   AND grupo ~* '^\s*huevos?\M' AND nombre ~* '^(con aliños|sin aliños|normal)$';

-- "Huevo adicional con aliños" y "… normal" vuelven a ser uno solo.
UPDATE menu_ingredientes c SET activo = false
 WHERE c.item_id IN (SELECT id FROM otros) AND c.activo AND c.tipo = 'extra' AND c.nombre ~* '\mhuevos?\M.* con aliños$'
   AND EXISTS (SELECT 1 FROM menu_ingredientes o WHERE o.item_id = c.item_id AND o.activo AND o.tipo = 'extra' AND o.nombre ~* '\mhuevos?\M.* normal$|^huevos? normal$');
UPDATE menu_ingredientes SET nombre = regexp_replace(nombre, ' normal$', '', 'i')
 WHERE item_id IN (SELECT id FROM otros) AND activo AND tipo = 'extra' AND nombre ~* '\mhuevos?\M' AND nombre ~* ' normal$';

-- En los desayunos con huevo tiene que estar: se vuelve a poner donde se quitó.
UPDATE menu_ingredientes SET activo = true WHERE id IN (
  SELECT DISTINCT ON (g.item_id, g.nombre) g.id
    FROM menu_ingredientes g JOIN menu_items mi ON mi.id = g.item_id AND mi.activo
    JOIN menu_categorias mc ON mc.id = mi.categoria_id AND mc.nombre ~* 'desayuno'
   WHERE g.tipo = 'opcion' AND g.nombre IN ('Con aliños', 'Normal') AND g.grupo ~* '^\s*huevos?\M'
     AND NOT EXISTS (SELECT 1 FROM menu_ingredientes a WHERE a.item_id = g.item_id AND a.activo AND a.tipo = 'opcion' AND a.nombre ~* 'aliño')
   ORDER BY g.item_id, g.nombre, g.id DESC);
SELECT poner_huevo(id) FROM menu_items WHERE activo;
