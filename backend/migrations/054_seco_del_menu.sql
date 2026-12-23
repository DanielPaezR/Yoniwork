-- El seco del menú del día siempre trae lo mismo: se escribe una sola vez y
-- vale para todos los menús completos y los secos.
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS seco_incluye VARCHAR(200) NOT NULL DEFAULT '';
UPDATE negocios SET seco_incluye = 'Arroz, ensalada, banano y arepa' WHERE tipo <> 'discoteca' AND seco_incluye = '';

-- El menú completo ya se puede crear solo con la sopa. A los que les pusieron
-- un punto en el seco para poder guardarlos se les quita.
UPDATE menu_ciclo_dias SET platos = (
  SELECT jsonb_agg(CASE WHEN e->>'tipo' = 'menu' AND COALESCE(e->>'sopa', '') <> '' AND COALESCE(e->>'seco', '') !~ '[[:alnum:]]'
                        THEN (e - 'seco') || jsonb_build_object('nombre', (e->>'sopa') || ' con su seco') ELSE e END ORDER BY n)
    FROM jsonb_array_elements(platos) WITH ORDINALITY AS t(e, n))
 WHERE platos @> '[{"tipo": "menu"}]';

UPDATE menu_platos_dia p SET activo = false
 WHERE activo AND tipo = 'menu' AND COALESCE(sopa, '') <> '' AND COALESCE(secos->>0, '') !~ '[[:alnum:]]'
   AND EXISTS (SELECT 1 FROM menu_platos_dia o WHERE o.negocio_id = p.negocio_id AND o.activo AND o.tipo = 'menu' AND o.id < p.id
                AND lower(o.sopa) = lower(p.sopa) AND COALESCE(o.secos->>0, '') !~ '[[:alnum:]]');
UPDATE menu_platos_dia SET nombre = sopa || ' con su seco', secos = '[]'
 WHERE activo AND tipo = 'menu' AND COALESCE(sopa, '') <> '' AND COALESCE(secos->>0, '') !~ '[[:alnum:]]';
