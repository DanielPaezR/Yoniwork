-- Orden de la cocina: por defecto el de llegada; si el personal mueve un
-- pedido, aquí queda su lugar (en segundos, igual que la hora de llegada).
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS orden DOUBLE PRECISION;
-- Lo que se agrega a una mesa mientras su pedido sigue en la cocina entra en
-- la misma tarjeta, como adicional de esa comanda.
ALTER TABLE comandas ADD COLUMN IF NOT EXISTS adicional_de INT REFERENCES comandas(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS comandas_adicional_idx ON comandas (adicional_de) WHERE adicional_de IS NOT NULL;
