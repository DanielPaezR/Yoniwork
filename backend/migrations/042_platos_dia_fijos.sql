-- Platos de la lista del menú del día que van todos los días, sin tener que
-- ponerlos en cada uno (como los frijoles, que son un plato de la carta).
ALTER TABLE menu_platos_dia ADD COLUMN IF NOT EXISTS fijo BOOLEAN NOT NULL DEFAULT false;

-- El Mirador: la carne molida va siempre en los secos.
INSERT INTO menu_platos_dia (negocio_id, nombre, tipo, fijo)
SELECT id, 'Carne molida', 'seco', true FROM negocios WHERE nombre = 'El Mirador'
ON CONFLICT (negocio_id, lower(nombre)) WHERE activo DO UPDATE SET fijo = true, tipo = 'seco';
