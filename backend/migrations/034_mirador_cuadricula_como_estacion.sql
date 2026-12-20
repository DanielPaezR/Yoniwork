-- El Mirador con el plano del mismo tamaño y orientación que La Estación:
-- de pie, 4 de ancho por 7 de fondo, con las mesas del mismo tamaño.
-- El plano estaba acostado (más ancho que largo), así que se gira un cuarto
-- de vuelta a la izquierda: lo que estaba a la derecha (los ventanales) queda
-- arriba, la entrada de la izquierda queda abajo y la barra de abajo queda a
-- la derecha, como en La Estación. Cada mesa conserva su lugar respecto a
-- las demás; si su celda ya está ocupada, va a la libre más cercana.
-- Solo cambia dónde se dibujan: cuentas, nombres y QR no se tocan.
DO $$
DECLARE
  neg INT; cols_ant INT; filas_ant INT; girar BOOLEAN;
  cols INT := 4; filas INT := 7; margen REAL := 6; relleno REAL := 0.09;
  w REAL; h REAL; m RECORD; cw INT; ch INT; tx REAL; ty REAL;
  mejor_c INT; mejor_f INT; mejor_d REAL; d REAL; c INT; f INT; libre BOOLEAN;
  oc INT; ofi INT; oca INT; ocal INT;
BEGIN
  SELECT id, plano_columnas, plano_filas INTO neg, cols_ant, filas_ant
    FROM negocios WHERE nombre ILIKE '%mirador%' ORDER BY id LIMIT 1;
  IF neg IS NULL THEN RETURN; END IF;
  cols_ant := GREATEST(COALESCE(cols_ant, 3), 1); filas_ant := GREATEST(COALESCE(filas_ant, 4), 1);
  girar := cols_ant > filas_ant;

  CREATE TEMP TABLE ocupadas (zona INT, col INT, fila INT) ON COMMIT DROP;
  w := (100 - 2 * margen) / cols;
  h := (100 - 2 * margen) / filas;

  FOR m IN
    SELECT id, COALESCE(zona_id, 0) AS zona, celda_col, celda_fila,
           COALESCE(celdas_ancho, 1) AS ca, COALESCE(celdas_alto, 1) AS cal,
           COALESCE(pos_x, 0) AS px, COALESCE(pos_y, 0) AS py, COALESCE(ancho, 0) AS an, COALESCE(alto, 0) AS al
      FROM mesas WHERE negocio_id = neg AND activo
     ORDER BY celda_fila NULLS LAST, celda_col NULLS LAST, pos_y, pos_x, id
  LOOP
    -- Celda de antes (si no tenía, se saca de su posición).
    oca := GREATEST(m.ca, 1); ocal := GREATEST(m.cal, 1);
    oc := COALESCE(m.celda_col, LEAST(cols_ant - 1, floor((m.px + m.an / 2) / 100 * cols_ant)::int));
    ofi := COALESCE(m.celda_fila, LEAST(filas_ant - 1, floor((m.py + m.al / 2) / 100 * filas_ant)::int));
    IF girar THEN
      cw := LEAST(ocal, cols); ch := LEAST(oca, filas);
      -- Columna nueva = fila de antes; fila nueva = columnas desde la derecha.
      -- Las filas de antes se reparten a lo ancho, dejando pasillo entre ellas.
      tx := CASE WHEN filas_ant <= 1 THEN 0
                 WHEN filas_ant <= cols THEN floor(ofi * (cols - cw)::real / (filas_ant - 1) + 0.5)
                 ELSE (ofi + 0.5) * cols / filas_ant - cw / 2.0 END;
      ty := CASE WHEN cols_ant <= filas THEN cols_ant - oc - oca ELSE (cols_ant - oc - oca / 2.0) * filas / cols_ant - ch / 2.0 END;
    ELSE
      cw := LEAST(oca, cols); ch := LEAST(ocal, filas);
      tx := (oc + oca / 2.0) * cols / cols_ant - cw / 2.0;
      ty := CASE WHEN filas_ant <= filas THEN ofi ELSE (ofi + ocal / 2.0) * filas / filas_ant - ch / 2.0 END;
    END IF;
    mejor_d := NULL;
    FOR f IN 0 .. filas - ch LOOP
      FOR c IN 0 .. cols - cw LOOP
        SELECT NOT EXISTS (SELECT 1 FROM ocupadas o WHERE o.zona = m.zona
                             AND o.col BETWEEN c AND c + cw - 1 AND o.fila BETWEEN f AND f + ch - 1) INTO libre;
        IF libre THEN
          d := power(c - tx, 2) + power(f - ty, 2);
          IF mejor_d IS NULL OR d < mejor_d THEN mejor_d := d; mejor_c := c; mejor_f := f; END IF;
        END IF;
      END LOOP;
    END LOOP;
    IF mejor_d IS NULL THEN
      UPDATE mesas SET celda_col = NULL, celda_fila = NULL WHERE id = m.id;  -- no cabe: queda sin ubicar
      CONTINUE;
    END IF;
    INSERT INTO ocupadas SELECT m.zona, cc, ff FROM generate_series(mejor_c, mejor_c + cw - 1) cc, generate_series(mejor_f, mejor_f + ch - 1) ff;
    UPDATE mesas SET celda_col = mejor_c, celda_fila = mejor_f, celdas_ancho = cw, celdas_alto = ch,
      pos_x = margen + mejor_c * w + w * relleno, pos_y = margen + mejor_f * h + h * relleno,
      ancho = cw * w - 2 * w * relleno, alto = ch * h - 2 * h * relleno
     WHERE id = m.id;
  END LOOP;

  -- Lo que no es mesa (paredes, ventanas, barra, entrada…) gira igual.
  IF girar THEN
    UPDATE plano_elementos SET pos_x = pos_y, pos_y = GREATEST(0, 100 - pos_x - ancho), ancho = alto, alto = ancho
     WHERE negocio_id = neg;
  END IF;

  UPDATE negocios SET plano_columnas = cols, plano_filas = filas WHERE id = neg;
  -- Las zonas pintadas en la cuadrícula ya no calzan con las celdas nuevas.
  DELETE FROM plano_zona_celdas WHERE negocio_id = neg;
END $$;
