-- El Mirador de pie, como La Estación: el plano estaba acostado (más ancho
-- que largo) y se gira un cuarto de vuelta a la izquierda, sin reacomodar
-- nada. Lo que estaba a la derecha (los ventanales) queda arriba, la entrada
-- de la izquierda queda abajo y la barra de abajo queda a la derecha. Cada
-- mesa queda en la misma celda, girada; así el plano se ve más grande en el
-- celular. Cuentas, nombres y QR no se tocan.
DO $$
DECLARE
  neg INT; cols_ant INT; filas_ant INT;
  margen REAL := 6; relleno REAL := 0.09; w REAL; h REAL;
BEGIN
  SELECT id, plano_columnas, plano_filas INTO neg, cols_ant, filas_ant
    FROM negocios WHERE nombre ILIKE '%mirador%' ORDER BY id LIMIT 1;
  IF neg IS NULL OR cols_ant IS NULL OR filas_ant IS NULL OR cols_ant <= filas_ant THEN RETURN; END IF;

  -- Giro a la izquierda: columna nueva = fila de antes; fila nueva = contada desde la derecha.
  UPDATE mesas SET
      celda_col = celda_fila,
      celda_fila = cols_ant - celda_col - COALESCE(celdas_ancho, 1),
      celdas_ancho = COALESCE(celdas_alto, 1),
      celdas_alto = COALESCE(celdas_ancho, 1)
   WHERE negocio_id = neg AND activo AND celda_col IS NOT NULL AND celda_fila IS NOT NULL;

  -- La posición guardada, de acuerdo con la celda nueva.
  w := (100 - 2 * margen) / filas_ant;
  h := (100 - 2 * margen) / cols_ant;
  UPDATE mesas SET pos_x = margen + celda_col * w + w * relleno, pos_y = margen + celda_fila * h + h * relleno,
      ancho = celdas_ancho * w - 2 * w * relleno, alto = celdas_alto * h - 2 * h * relleno
   WHERE negocio_id = neg AND activo AND celda_col IS NOT NULL;
  -- Las que no tenían celda giran por su posición.
  UPDATE mesas SET pos_x = pos_y, pos_y = GREATEST(0, 100 - pos_x - ancho), ancho = alto, alto = ancho
   WHERE negocio_id = neg AND activo AND celda_col IS NULL;

  -- Lo que no es mesa (paredes, ventanas, barra, entrada…) gira igual.
  UPDATE plano_elementos SET pos_x = pos_y, pos_y = GREATEST(0, 100 - pos_x - ancho), ancho = alto, alto = ancho
   WHERE negocio_id = neg;

  -- Las zonas pintadas también giran.
  UPDATE plano_zona_celdas SET col = fila + 1000, fila = cols_ant - 1 - col WHERE negocio_id = neg;
  UPDATE plano_zona_celdas SET col = col - 1000 WHERE negocio_id = neg;

  UPDATE negocios SET plano_columnas = filas_ant, plano_filas = cols_ant WHERE id = neg;
END $$;
