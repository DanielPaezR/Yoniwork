-- Menú del día por partes: solo el seco también puede tener su precio
-- (NULL = el del menú). precio_solo_sopa sirve además en una sopa fija
-- (frijoles): lo que vale sola, sin seco (NULL = el de la carta).
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS precio_solo_seco NUMERIC(12,2);
