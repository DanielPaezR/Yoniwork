-- 1) El ciclo del menú del día ya no se salta los domingos.
UPDATE menu_ciclos SET salta_domingo = false WHERE activo AND salta_domingo;

-- 2) Código corto para abrir la pantalla de cocina a mano en el televisor
--    (yoniwork…/c/abc234 en vez de /k/ y 24 letras). Sin letras que se
--    confunden (i, l, o, 0, 1).
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS cocina_codigo VARCHAR(12) UNIQUE;

DO $$
DECLARE
  n RECORD;
  letras TEXT := 'abcdefghjkmnpqrstuvwxyz23456789';
  cod TEXT;
BEGIN
  FOR n IN SELECT id FROM negocios WHERE cocina_token IS NOT NULL AND cocina_codigo IS NULL LOOP
    LOOP
      cod := '';
      FOR k IN 1..6 LOOP
        cod := cod || substr(letras, 1 + floor(random() * length(letras))::int, 1);
      END LOOP;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM negocios WHERE cocina_codigo = cod);
    END LOOP;
    UPDATE negocios SET cocina_codigo = cod WHERE id = n.id;
  END LOOP;
END $$;
