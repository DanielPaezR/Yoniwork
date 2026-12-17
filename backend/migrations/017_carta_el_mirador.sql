-- Categoría de adiciones: sus productos (porción de arroz, huevo…) se pueden
-- sumar a cualquier plato de la cocina, con el precio que tienen en la carta.
ALTER TABLE menu_categorias ADD COLUMN IF NOT EXISTS adiciones BOOLEAN NOT NULL DEFAULT false;

-- Carta de El Mirador (la impresa, dic 2026). Precio 0 = falta ponerlo: no
-- se puede vender hasta que Yoni lo llene. Solo los desayunos traen precio.
-- Solo agrega lo que no exista (por nombre), así no duplica nada.
DO $$
DECLARE
  neg INT; cid INT; iid INT; c JSONB; it JSONB; p JSONB; q JSONB;
  kc INT := 0; ki INT; kp INT;
  carta JSONB := $carta$[
    {"cat": "Desayunos", "destino": "cocina", "items": [
      {"nombre": "Calentao tradicional", "desc": "Calentao, tajada de maduro, arepa, quesito y chocolate", "precio": 14000,
       "pres": [["Con huevo", 14000], ["Con chicharrón", 19000], ["Con chorizo", 19000], ["Con carne", 19000]],
       "quitar": ["Tajada de maduro", "Arepa", "Quesito", "Chocolate"]},
      {"nombre": "Huevos especiales", "desc": "En cacerola, revueltos o con aliños, con arepa, quesito y chocolate", "precio": 12000,
       "pres": [["En cacerola", 12000], ["Revueltos", 12000], ["Con aliños", 12000]],
       "quitar": ["Arepa", "Quesito", "Chocolate"]},
      {"nombre": "Arepa y quesito", "desc": "Incluye chocolate", "precio": 6000, "quitar": ["Chocolate"]},
      {"nombre": "Arepa de chócolo con quesito", "desc": "Incluye chocolate", "precio": 7000, "quitar": ["Chocolate"]}
    ]},
    {"cat": "Almuerzos", "destino": "cocina", "items": [
      {"nombre": "Bandejas", "desc": "Arroz, ensalada, arepa, sopa de frijol, tajada de maduro o papas, jugo del día o guandolo",
       "pres": [["Con carne molida", 0], ["Con chicharrón", 0], ["Con carne de res", 0], ["Con carne de cerdo", 0], ["Con pechuga", 0], ["Con trucha o tilapia", 0]],
       "quitar": ["Arroz", "Ensalada", "Arepa", "Sopa de frijol"]},
      {"nombre": "Bandeja paisa", "desc": "Arroz, frijoles, chicharrón, chorizo, morcilla, huevo, maduro, aguacate, ensalada y arepa",
       "quitar": ["Arroz", "Frijoles", "Chicharrón", "Chorizo", "Morcilla", "Huevo", "Maduro", "Aguacate", "Ensalada", "Arepa"]},
      {"nombre": "Menú del día", "desc": "Pregunta por nuestras especialidades. Incluye seco, sopa y bebida", "quitar": ["Sopa"]},
      {"nombre": "Secos", "desc": "Arroz, ensalada, arepa, tajada de plátano o papas, jugo del día o guandolo. No aplica para pescados",
       "quitar": ["Arroz", "Ensalada", "Arepa"]},
      {"nombre": "Cazuela", "desc": "Frijol, chicharrón, chorizo, maduro, aguacate, arepa y ripio",
       "quitar": ["Chicharrón", "Chorizo", "Maduro", "Aguacate", "Arepa", "Ripio"]},
      {"nombre": "Picada personal", "desc": "Cerdo, chicharrón, chorizo, papas, arepa, aguacate y tomate",
       "quitar": ["Cerdo", "Chicharrón", "Chorizo", "Papas", "Arepa", "Aguacate", "Tomate"]}
    ]},
    {"cat": "Menú infantil", "destino": "cocina", "items": [
      {"nombre": "Salchipapas"}, {"nombre": "Papas con nuggets"}
    ]},
    {"cat": "Bebidas", "destino": "barra", "items": [
      {"nombre": "Gaseosa 350 ml"}, {"nombre": "Tutti frutti 250 ml"}, {"nombre": "Gatorade"}, {"nombre": "Monster"},
      {"nombre": "Cerveza"}, {"nombre": "Agua natural"}, {"nombre": "Agua con gas"}, {"nombre": "Té Hatsú"}, {"nombre": "H2O"},
      {"nombre": "Bretaña"}, {"nombre": "Saviloe"}, {"nombre": "Vive 100"}, {"nombre": "Vaso de leche"},
      {"nombre": "3 Cordilleras"}, {"nombre": "Gaseosa 1.5 L"}
    ]},
    {"cat": "Adiciones", "destino": "cocina", "adiciones": true, "items": [
      {"nombre": "Porción de sopa"}, {"nombre": "Porción de frijol"}, {"nombre": "Porción de arroz"}, {"nombre": "Papas francesas"},
      {"nombre": "Porción de carne"}, {"nombre": "Porción de ensalada"}, {"nombre": "Maduro"}, {"nombre": "Arepa"},
      {"nombre": "Huevo"}, {"nombre": "Porción de queso"}, {"nombre": "Mazamorra"}, {"nombre": "Chocolate"},
      {"nombre": "Café"}, {"nombre": "Tinto"}, {"nombre": "Aromática"}
    ]}
  ]$carta$;
BEGIN
  SELECT id INTO neg FROM negocios WHERE nombre ILIKE '%mirador%' ORDER BY id LIMIT 1;
  IF neg IS NULL THEN SELECT id INTO neg FROM negocios WHERE tipo = 'restaurante' ORDER BY id LIMIT 1; END IF;
  IF neg IS NULL THEN RETURN; END IF;
  FOR c IN SELECT * FROM jsonb_array_elements(carta) LOOP
    kc := kc + 1;
    SELECT id INTO cid FROM menu_categorias WHERE negocio_id = neg AND activo AND lower(nombre) = lower(c->>'cat') ORDER BY id LIMIT 1;
    IF cid IS NULL THEN
      INSERT INTO menu_categorias (negocio_id, nombre, destino, orden) VALUES (neg, c->>'cat', c->>'destino', kc) RETURNING id INTO cid;
    END IF;
    IF (c->>'adiciones')::boolean THEN UPDATE menu_categorias SET adiciones = true WHERE id = cid; END IF;
    ki := 0;
    FOR it IN SELECT * FROM jsonb_array_elements(c->'items') LOOP
      ki := ki + 1;
      CONTINUE WHEN EXISTS (SELECT 1 FROM menu_items WHERE negocio_id = neg AND activo AND lower(nombre) = lower(it->>'nombre'));
      INSERT INTO menu_items (negocio_id, categoria_id, nombre, descripcion, precio, orden)
      VALUES (neg, cid, it->>'nombre', it->>'desc', COALESCE((it->>'precio')::numeric, 0), ki) RETURNING id INTO iid;
      kp := 0;
      FOR p IN SELECT * FROM jsonb_array_elements(COALESCE(it->'pres', '[]')) LOOP
        INSERT INTO menu_presentaciones (item_id, nombre, precio, orden) VALUES (iid, p->>0, (p->>1)::numeric, kp);
        kp := kp + 1;
      END LOOP;
      kp := 0;
      FOR q IN SELECT * FROM jsonb_array_elements(COALESCE(it->'quitar', '[]')) LOOP
        INSERT INTO menu_ingredientes (item_id, nombre, tipo, precio, orden) VALUES (iid, q #>> '{}', 'quitar', 0, kp);
        kp := kp + 1;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;
