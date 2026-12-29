-- El Mirador, pedido del dueño: todos los platos suben $1.000 (desayunos,
-- almuerzos, menú infantil y las partes del menú del día). Las bebidas y las
-- adiciones siguen igual. Lo que no tiene precio (0) no se toca, y las cuentas
-- ya abiertas conservan el precio con que se pidió cada plato.
DO $$
DECLARE platos INT[];
BEGIN
  SELECT array_agg(i.id) INTO platos
    FROM menu_items i JOIN menu_categorias c ON c.id = i.categoria_id JOIN negocios n ON n.id = i.negocio_id
   WHERE n.nombre = 'El Mirador' AND i.activo AND c.activo AND NOT COALESCE(c.adiciones, false) AND c.nombre !~* 'bebida';
  UPDATE menu_presentaciones SET precio = precio + 1000 WHERE item_id = ANY(platos) AND activo AND precio > 0;
  UPDATE menu_items SET
         precio = CASE WHEN precio > 0 THEN precio + 1000 ELSE precio END,
         precio_solo_sopa = CASE WHEN precio_solo_sopa > 0 THEN precio_solo_sopa + 1000 ELSE precio_solo_sopa END,
         precio_solo_seco = CASE WHEN precio_solo_seco > 0 THEN precio_solo_seco + 1000 ELSE precio_solo_seco END,
         precios_secos = CASE WHEN jsonb_typeof(precios_secos) = 'array' AND jsonb_array_length(precios_secos) > 0 THEN (
           SELECT jsonb_agg(CASE WHEN (e->>'precio')::numeric > 0 THEN e || jsonb_build_object('precio', (e->>'precio')::numeric + 1000) ELSE e END ORDER BY n)
             FROM jsonb_array_elements(precios_secos) WITH ORDINALITY AS t(e, n)) ELSE precios_secos END
   WHERE id = ANY(platos);
END $$;
