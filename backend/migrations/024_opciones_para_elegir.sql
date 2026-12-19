-- Opciones para elegir una (sabor de la gaseosa o del jugo, proteína de la
-- porción…): ingredientes de tipo 'opcion' agrupados por "grupo" (Sabor,
-- Proteína…). De cada grupo se elige una; puede tener recargo.
ALTER TABLE menu_ingredientes DROP CONSTRAINT IF EXISTS menu_ingredientes_tipo_check;
ALTER TABLE menu_ingredientes ADD CONSTRAINT menu_ingredientes_tipo_check CHECK (tipo IN ('quitar', 'extra', 'opcion'));
ALTER TABLE menu_ingredientes ADD COLUMN IF NOT EXISTS grupo VARCHAR(40);
