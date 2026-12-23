-- Todo plato que lleve huevo pregunta cómo va: con aliños o normal.
--
-- poner_huevo agrega ese grupo de opciones a un plato que menciona huevo en
-- el nombre, la descripción, una presentación o un ingrediente. Se llama aquí
-- para los que ya existen y al guardar un plato nuevo (rutas/menu.js). Si
-- Yoni quita el grupo de un plato no se vuelve a poner: la fila vieja queda.
CREATE OR REPLACE FUNCTION poner_huevo(p_item INT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
DECLARE
  plato RECORD;
  quitar RECORD;
  en INT[];
BEGIN
  SELECT mi.nombre, COALESCE(mi.descripcion, '') AS descripcion INTO plato
    FROM menu_items mi JOIN negocios n ON n.id = mi.negocio_id AND n.tipo = 'restaurante'
    LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
   WHERE mi.id = p_item AND mi.activo AND COALESCE(mc.destino, 'cocina') = 'cocina';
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

-- "Huevos con aliños" estaba entre lo que se quita del plato: ahora se escoge.
UPDATE menu_ingredientes g SET activo = false
  FROM menu_items mi JOIN negocios n ON n.id = mi.negocio_id AND n.tipo = 'restaurante'
 WHERE mi.id = g.item_id AND g.activo AND g.tipo = 'quitar' AND g.nombre ~* 'aliño';

UPDATE menu_ingredientes SET nombre = 'Normal' WHERE activo AND tipo = 'opcion' AND nombre ~* '^sin aliños$';

SELECT poner_huevo(id) FROM menu_items WHERE activo;
