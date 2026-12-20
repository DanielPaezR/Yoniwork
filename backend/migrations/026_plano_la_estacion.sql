-- Plano de La Estación como está el salón (fotos de dic 2026). Se ve como
-- si uno entrara: abajo el frente (la entrada, la ventana y la barra), arriba
-- el fondo (el balcón, la escalera y la pantalla grande). A la izquierda la
-- pared de las puertas verdes y a la derecha la del mural.
--
-- 4 mesas con cojines fijos (forma "sofa"):
--   · 2 entre las puertas (pared izquierda)
--   · 1 enfrente de la puerta del medio (pared del mural)
--   · 1 junto a la barra (delante de ella, hacia la entrada)
-- y 14 mesas sueltas, numeradas desde la entrada hacia el fondo.
--
-- Cuadrícula de 4 de ancho por 6 de fondo (cada celda, una mesa de 80×80).
-- La barra ocupa 2 celdas de la cuarta fila (contando desde el fondo), las
-- dos del lado del mural.
-- Las mesas que había se apagan (activo = false): la historia de sus cuentas
-- queda. Si hay alguna cuenta abierta en La Estación no se cambia nada y se
-- vuelve a intentar en el próximo arranque.
DO $$
DECLARE
  neg INT; m JSONB; id_mesa INT; w REAL; h REAL;
  cols INT := 4; filas INT := 6; margen REAL := 6; relleno REAL := 0.09;
  lista JSONB := $m$[
    {"n": "1",  "c": 0, "f": 5}, {"n": "2",  "c": 2, "f": 5}, {"n": "3",  "c": 3, "f": 5},
    {"n": "4",  "c": 1, "f": 4}, {"n": "5",  "c": 2, "f": 4},
    {"n": "6",  "c": 1, "f": 3},
    {"n": "7",  "c": 1, "f": 2}, {"n": "8",  "c": 2, "f": 2},
    {"n": "9",  "c": 1, "f": 1}, {"n": "10", "c": 2, "f": 1}, {"n": "11", "c": 3, "f": 1},
    {"n": "12", "c": 1, "f": 0}, {"n": "13", "c": 2, "f": 0}, {"n": "14", "c": 3, "f": 0},
    {"n": "Cojín Barra",     "c": 3, "f": 4, "sofa": true},
    {"n": "Cojín Puertas 1", "c": 0, "f": 3, "sofa": true},
    {"n": "Cojín Puertas 2", "c": 0, "f": 1, "sofa": true},
    {"n": "Cojín Mural",     "c": 3, "f": 2, "sofa": true}
  ]$m$;
BEGIN
  SELECT id INTO neg FROM negocios WHERE nombre ILIKE '%estaci%' ORDER BY id LIMIT 1;
  IF neg IS NULL THEN SELECT id INTO neg FROM negocios WHERE tipo = 'discoteca' ORDER BY id LIMIT 1; END IF;
  IF neg IS NULL THEN RETURN; END IF;

  IF EXISTS (SELECT 1 FROM cuentas_mesa WHERE negocio_id = neg AND estado = 'abierta' AND mesa_id IS NOT NULL) THEN
    RAISE EXCEPTION 'La Estación tiene cuentas abiertas en mesas: el plano nuevo se aplica cuando se cierren';
  END IF;

  -- Reservas que vienen en mesas que se apagan: quedan sin mesa, con nota.
  UPDATE reservas r SET notas = trim(concat_ws(' · ', r.notas, 'Antes en la mesa ' || m.nombre)), mesa_id = NULL
    FROM mesas m
   WHERE r.mesa_id = m.id AND m.negocio_id = neg AND m.activo AND r.fecha >= CURRENT_DATE
     AND m.nombre NOT IN (SELECT x->>'n' FROM jsonb_array_elements(lista) x);

  UPDATE mesas SET activo = false, celda_col = NULL, celda_fila = NULL
   WHERE negocio_id = neg AND activo AND nombre NOT IN (SELECT x->>'n' FROM jsonb_array_elements(lista) x);

  w := (100 - 2 * margen) / cols;
  h := (100 - 2 * margen) / filas;
  FOR m IN SELECT * FROM jsonb_array_elements(lista) LOOP
    id_mesa := NULL;
    SELECT id INTO id_mesa FROM mesas WHERE negocio_id = neg AND nombre = m->>'n' ORDER BY activo DESC, id LIMIT 1;
    IF id_mesa IS NULL THEN
      INSERT INTO mesas (negocio_id, nombre) VALUES (neg, m->>'n') RETURNING id INTO id_mesa;
    END IF;
    UPDATE mesas SET activo = true, por_limpiar = false,
      forma = CASE WHEN (m->>'sofa')::boolean THEN 'sofa' ELSE 'cuadrada' END,
      celda_col = (m->>'c')::int, celda_fila = (m->>'f')::int, celdas_ancho = 1, celdas_alto = 1,
      pos_x = margen + (m->>'c')::int * w + w * relleno, pos_y = margen + (m->>'f')::int * h + h * relleno,
      ancho = w - 2 * w * relleno, alto = h - 2 * h * relleno
     WHERE id = id_mesa;
  END LOOP;
  -- Si quedó otra activa con el mismo nombre (repetida), se apaga.
  UPDATE mesas a SET activo = false FROM mesas b
   WHERE a.negocio_id = neg AND b.negocio_id = neg AND a.activo AND b.activo AND a.nombre = b.nombre AND a.id > b.id;

  UPDATE negocios SET plano_columnas = cols, plano_filas = filas WHERE id = neg;
  DELETE FROM plano_zona_celdas WHERE negocio_id = neg;

  -- Lo que no es mesa, para ubicarse (en % del plano).
  DELETE FROM plano_elementos WHERE negocio_id = neg;
  INSERT INTO plano_elementos (negocio_id, tipo, etiqueta, pos_x, pos_y, ancho, alto) VALUES
    (neg, 'pared',  NULL,               0,    0,    100, 1.5),
    (neg, 'texto',  'Balcón arriba',    8,    1.8,  34,  3.5),
    (neg, 'texto',  'Escalera',         48,   1.8,  16,  3.5),
    (neg, 'cuadro', 'Pantalla',         68,   2,    24,  3),
    (neg, 'puerta', 'Puerta del medio', 0,    36,   4,   13),
    (neg, 'puerta', 'Puerta',           0,    65,   4,   13),
    (neg, 'cuadro', 'Mural',            96,   20,   4,   26),
    (neg, 'barra',  'Barra',            51,   51.5, 42,  11.7),
    (neg, 'puerta', 'Entrada',          6,    96.5, 18,  3.5),
    (neg, 'ventana', 'Ventana',         72,   96.5, 16,  3.5);
END $$;
