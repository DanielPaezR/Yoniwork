-- Plato que se cambió después de mandarlo a la cocina (otra presentación,
-- sin algo, otra adición…): la cocina lo ve marcado "CAMBIÓ".
ALTER TABLE cuenta_items ADD COLUMN IF NOT EXISTS cambiado_en TIMESTAMPTZ;
