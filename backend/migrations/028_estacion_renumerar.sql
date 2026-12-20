-- La Estación: las mesas quedan numeradas seguidas, del 1 (junto a la
-- entrada) al 10 (junto a la pantalla). Solo cambia el nombre: cada mesa
-- conserva su historia y su QR.
DO $$
DECLARE neg INT;
BEGIN
  SELECT id INTO neg FROM negocios WHERE nombre ILIKE '%estaci%' ORDER BY id LIMIT 1;
  IF neg IS NULL THEN SELECT id INTO neg FROM negocios WHERE tipo = 'discoteca' ORDER BY id LIMIT 1; END IF;
  IF neg IS NULL THEN RETURN; END IF;

  UPDATE mesas SET nombre = CASE nombre
      WHEN '4' THEN '2' WHEN '5' THEN '3' WHEN '7' THEN '4' WHEN '8' THEN '5'
      WHEN '9' THEN '6' WHEN '10' THEN '7' WHEN '13' THEN '8' WHEN '14' THEN '9'
      WHEN '15' THEN '10' END
   WHERE negocio_id = neg AND activo AND nombre IN ('4','5','7','8','9','10','13','14','15');
END $$;
