-- Además de sopas y secos sueltos, el menú del día puede tener menús
-- completos: una sopa con su seco, que se piden con un solo toque. El seco va
-- en secos; el nombre es "Sopa + Seco".
ALTER TABLE menu_platos_dia ADD COLUMN IF NOT EXISTS sopa VARCHAR(80);
ALTER TABLE menu_platos_dia ALTER COLUMN nombre TYPE VARCHAR(140);
ALTER TABLE menu_platos_dia DROP CONSTRAINT IF EXISTS menu_platos_dia_tipo_check;
ALTER TABLE menu_platos_dia ADD CONSTRAINT menu_platos_dia_tipo_check CHECK (tipo IN ('sopa', 'seco', 'menu'));
