-- Plano por cuadrícula: cuántas mesas caben de ancho (columnas) y de fondo
-- (filas), y en qué celda está cada mesa. La cuadrícula es por zona; si el
-- negocio no tiene zonas, se guarda en el negocio.
ALTER TABLE zonas    ADD COLUMN IF NOT EXISTS columnas INT, ADD COLUMN IF NOT EXISTS filas INT;
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS plano_columnas INT, ADD COLUMN IF NOT EXISTS plano_filas INT;
ALTER TABLE mesas    ADD COLUMN IF NOT EXISTS celda_col INT, ADD COLUMN IF NOT EXISTS celda_fila INT;
