-- La Estación, aspecto del local (fase 2): la tarima de madera de arriba a
-- la izquierda con su escalera al lado, y el baño debajo de la tarima.
-- Solo cambia lo que no es mesa; las mesas quedan donde están.
DO $$
DECLARE neg INT;
BEGIN
  SELECT id INTO neg FROM negocios WHERE nombre ILIKE '%estaci%' ORDER BY id LIMIT 1;
  IF neg IS NULL THEN SELECT id INTO neg FROM negocios WHERE tipo = 'discoteca' ORDER BY id LIMIT 1; END IF;
  IF neg IS NULL THEN RETURN; END IF;

  UPDATE plano_elementos SET etiqueta = 'Tarima', pos_x = 3, pos_y = 2.2, ancho = 41, alto = 15
   WHERE negocio_id = neg AND tipo = 'texto' AND etiqueta = 'Balcón arriba';
  UPDATE plano_elementos SET pos_x = 45.5, pos_y = 2.2, ancho = 9, alto = 15
   WHERE negocio_id = neg AND tipo = 'texto' AND etiqueta = 'Escalera';
  IF NOT EXISTS (SELECT 1 FROM plano_elementos WHERE negocio_id = neg AND etiqueta ILIKE '%baño%') THEN
    INSERT INTO plano_elementos (negocio_id, tipo, etiqueta, pos_x, pos_y, ancho, alto)
    VALUES (neg, 'texto', 'Baño debajo', 12, 10.5, 23, 4.5);
  END IF;
  UPDATE plano_elementos SET pos_y = 2.2, alto = 3.6
   WHERE negocio_id = neg AND tipo = 'cuadro' AND etiqueta = 'Pantalla';
END $$;
