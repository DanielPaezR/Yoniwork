-- La adición "Chocolate" (categorías de adiciones, o el chocolate que se pide
-- suelto) también se escoge con leche o sin leche. Con el grupo de opciones,
-- en los platos sale como "Chocolate (Con leche)" y "Chocolate (Sin leche)",
-- y pedido solo pide elegir. Solo a los que aún no tienen opciones.
INSERT INTO menu_ingredientes (item_id, nombre, tipo, precio, presentaciones, orden, grupo)
SELECT mi.id, o.nombre, 'opcion', 0, '{}', 900 + o.n, 'Chocolate'
  FROM menu_items mi
  LEFT JOIN menu_categorias mc ON mc.id = mi.categoria_id
  CROSS JOIN (VALUES (1, 'Con leche'), (2, 'Sin leche')) AS o(n, nombre)
 WHERE mi.activo
   AND ((mc.adiciones AND mi.nombre ILIKE '%chocolate%')
        OR lower(trim(mi.nombre)) IN ('chocolate', 'taza de chocolate', 'chocolate caliente'))
   AND NOT EXISTS (SELECT 1 FROM menu_ingredientes x WHERE x.item_id = mi.id AND x.activo AND x.tipo = 'opcion');
