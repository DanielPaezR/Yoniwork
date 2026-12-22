-- Lista de platos del menú del día: se escriben una vez (con lo que incluyen
-- y los secos que se pueden escoger) y cada día se marcan con un toque los de hoy.
CREATE TABLE IF NOT EXISTS menu_platos_dia (
  id         SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  nombre     VARCHAR(80) NOT NULL,
  incluye    VARCHAR(200) NOT NULL DEFAULT '',
  secos      JSONB NOT NULL DEFAULT '[]', -- ["Carne molida", "Carne de res"]
  activo     BOOLEAN NOT NULL DEFAULT true,
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS menu_platos_dia_nombre ON menu_platos_dia (negocio_id, lower(nombre)) WHERE activo;

-- Los que se marcaron para ese día (ids). NULL = los que trae el ciclo.
ALTER TABLE menu_dia ADD COLUMN IF NOT EXISTS platos JSONB;

-- La lista arranca con los platos que ya están en el ciclo. Si un nombre se
-- repite con distinto "incluye", queda vacío y cada día del ciclo usa el suyo.
INSERT INTO menu_platos_dia (negocio_id, nombre, incluye)
SELECT negocio_id, min(nombre), CASE WHEN count(DISTINCT NULLIF(incluye, '')) = 1 THEN max(incluye) ELSE '' END
FROM (
  SELECT c.negocio_id, left(trim(p->>'nombre'), 80) AS nombre, left(trim(COALESCE(p->>'incluye', '')), 200) AS incluye
  FROM menu_ciclos c JOIN menu_ciclo_dias d ON d.ciclo_id = c.id, jsonb_array_elements(d.platos) p
  WHERE c.activo
) x
WHERE nombre <> ''
GROUP BY negocio_id, lower(nombre)
ON CONFLICT DO NOTHING;
