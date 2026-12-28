-- Lo que se trajo (legumbres, tienda, mercancía): al pagarlo queda como gasto
-- en Finanzas. ya_anotado = Yoni ya lo había anotado aparte.
ALTER TABLE compras_negocio ADD COLUMN IF NOT EXISTS movimiento_id INT REFERENCES movimientos(id);
ALTER TABLE compras_negocio ADD COLUMN IF NOT EXISTS ya_anotado BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS compras_negocio_movimiento ON compras_negocio (movimiento_id) WHERE movimiento_id IS NOT NULL;

-- Metas del mes por negocio: { "ventas_mes": n, "ganancia_mes": n }
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS metas JSONB NOT NULL DEFAULT '{}';
