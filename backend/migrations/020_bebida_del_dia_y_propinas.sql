-- Bebida del día: cada día se escriben las bebidas que hay (jugo de mora,
-- limonada, guandolo…) y en los platos que la incluyen cada persona elige.
ALTER TABLE menu_dia ADD COLUMN IF NOT EXISTS bebidas JSONB NOT NULL DEFAULT '[]';
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS incluye_bebida BOOLEAN NOT NULL DEFAULT false;

-- En El Mirador los almuerzos traen jugo del día o guandolo.
UPDATE menu_items i SET incluye_bebida = true
FROM menu_categorias c
WHERE c.id = i.categoria_id AND lower(c.nombre) = 'almuerzos' AND i.nombre IN ('Bandejas', 'Menú del día', 'Secos')
  AND i.negocio_id = (SELECT id FROM negocios WHERE nombre ILIKE '%mirador%' ORDER BY id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM menu_items x WHERE x.negocio_id = i.negocio_id AND x.incluye_bebida);

-- Propinas: se anotan al cobrar, aparte de lo vendido.
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS propina_metodo VARCHAR(15);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS propina_cuenta_dinero_id INT REFERENCES cuentas_dinero(id);
INSERT INTO categorias_movimiento (nombre, tipo, icono, orden) VALUES ('Propinas del equipo', 'ingreso', 'heart-handshake', 90)
ON CONFLICT (nombre, tipo) DO NOTHING;
