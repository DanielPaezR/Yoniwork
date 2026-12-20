-- Los desayunos traen chocolate (se puede quitar). Sin quitarlo, se escoge
-- si va con leche o sin leche: a cada plato que trae "Chocolate" para quitar
-- se le agrega el grupo de opciones "Chocolate" (Con leche / Sin leche, sin
-- recargo). Si quitan el chocolate, el grupo deja de pedirse.
INSERT INTO menu_ingredientes (item_id, nombre, tipo, precio, presentaciones, orden, grupo)
SELECT q.item_id, o.nombre, 'opcion', 0, q.presentaciones, 900 + o.n, 'Chocolate'
  FROM menu_ingredientes q
  JOIN menu_items mi ON mi.id = q.item_id AND mi.activo
  CROSS JOIN (VALUES (1, 'Con leche'), (2, 'Sin leche')) AS o(n, nombre)
 WHERE q.activo AND q.tipo = 'quitar' AND lower(trim(q.nombre)) = 'chocolate'
   AND NOT EXISTS (SELECT 1 FROM menu_ingredientes x
                    WHERE x.item_id = q.item_id AND x.activo AND x.tipo = 'opcion' AND lower(trim(x.grupo)) = 'chocolate');
