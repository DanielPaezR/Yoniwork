-- El menú del día se separa en sopas y secos. NULL = según el nombre (lo que
-- empieza por sopa, sancocho, ajiaco… es sopa); se cambia al editar el plato.
ALTER TABLE menu_platos_dia ADD COLUMN IF NOT EXISTS tipo TEXT CHECK (tipo IN ('sopa', 'seco'));
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS fijo_dia_tipo TEXT CHECK (fijo_dia_tipo IN ('sopa', 'seco'));
-- Del menú del día se puede pedir sopa y seco, solo el seco (vale lo mismo) o
-- solo la sopa: esa tiene su precio (NULL = el del menú).
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS precio_solo_sopa NUMERIC(12,2);
