-- El Mirador lleva domicilios a toda la zona urbana. No se promete un tiempo
-- de entrega, así que "Cuánto se demora" queda vacío. Si ya escribieron la
-- zona en Carta y juegos, se respeta.
UPDATE negocios SET carta = COALESCE(carta, '{}'::jsonb) || '{"domicilio_zona": "Toda la zona urbana"}'::jsonb
WHERE nombre ILIKE '%mirador%' AND COALESCE(carta->>'domicilio_zona', '') = '';
