-- Huevos especiales: "Con aliños" era una presentación más (en cacerola,
-- revueltos, con aliños). Ahora se escoge aparte: el tipo y, además, con o
-- sin aliños. El grupo se llama "Huevos" para que en la cocina se lea
-- "Huevos con aliños" / "Huevos sin aliños". Los pericos ya llevan aliños.
INSERT INTO menu_ingredientes (item_id, nombre, tipo, precio, presentaciones, orden, grupo)
SELECT mi.id, o.nombre, 'opcion',
       -- Si "Con aliños" valía más que los demás, esa diferencia queda de recargo.
       CASE WHEN o.n = 1 THEN GREATEST(0, COALESCE(
         (SELECT max(precio) FROM menu_presentaciones p WHERE p.item_id = mi.id AND p.activo AND p.nombre ~* 'aliño')
         - (SELECT max(precio) FROM menu_presentaciones p WHERE p.item_id = mi.id AND p.activo AND p.nombre !~* 'aliño'), 0)) ELSE 0 END,
       '{}', o.n, 'Huevos'
  FROM menu_items mi
  LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
  CROSS JOIN (VALUES (1, 'Con aliños'), (2, 'Sin aliños')) AS o(n, nombre)
 WHERE mi.activo AND mi.nombre ~* '^huevos' AND mi.nombre !~* 'perico' AND NOT COALESCE(mc.adiciones, false)
   AND NOT EXISTS (SELECT 1 FROM menu_ingredientes x WHERE x.item_id = mi.id AND x.activo AND x.tipo = 'opcion' AND x.nombre ~* 'aliño');

-- La presentación "Con aliños" sobra si quedan otras para escoger.
UPDATE menu_presentaciones p SET activo = false
 WHERE p.activo AND p.nombre ~* 'aliño'
   AND EXISTS (SELECT 1 FROM menu_ingredientes g WHERE g.item_id = p.item_id AND g.activo AND g.tipo = 'opcion' AND g.grupo = 'Huevos' AND g.nombre ~* 'aliño')
   AND EXISTS (SELECT 1 FROM menu_presentaciones q WHERE q.item_id = p.item_id AND q.activo AND q.nombre !~* 'aliño');

UPDATE menu_items SET descripcion = 'En cacerola o revueltos, con o sin aliños, con arepa, quesito y chocolate'
 WHERE descripcion = 'En cacerola, revueltos o con aliños, con arepa, quesito y chocolate';
