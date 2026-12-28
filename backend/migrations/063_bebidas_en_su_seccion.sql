-- Carta de El Mirador, pedido de Yoni: un solo Monster, sin gaseosa de 1,5 L y
-- las bebidas que estaban en "Adiciones" pasan a "Bebidas". Lo que se quita
-- queda inactivo: las ventas ya hechas lo conservan.
DO $$
DECLARE neg INT; beb INT; ult INT;
BEGIN
  SELECT id INTO neg FROM negocios WHERE nombre = 'El Mirador' ORDER BY id LIMIT 1;
  UPDATE menu_items SET activo = false
   WHERE negocio_id = neg AND activo AND nombre ~* '^gaseosa 1[.,]5 ?l$';
  UPDATE menu_items m SET activo = false
   WHERE negocio_id = neg AND activo AND lower(nombre) = 'monster'
     AND EXISTS (SELECT 1 FROM menu_items o WHERE o.negocio_id = neg AND o.activo AND lower(o.nombre) = 'monster' AND o.precio = m.precio AND o.id < m.id);
  SELECT id INTO beb FROM menu_categorias WHERE negocio_id = neg AND activo AND lower(nombre) = 'bebidas' ORDER BY id LIMIT 1;
  IF beb IS NULL THEN RETURN; END IF;
  SELECT COALESCE(max(orden), 0) INTO ult FROM menu_items WHERE categoria_id = beb AND activo;
  UPDATE menu_items i SET categoria_id = beb, orden = ult + 1
    FROM menu_categorias c
   WHERE c.id = i.categoria_id AND c.adiciones AND i.negocio_id = neg AND i.activo
     AND i.nombre ~* '^(coca-cola zero|canad[aá] dry|hit |guandolo$|aguapanela$|capuchino)';
END $$;
