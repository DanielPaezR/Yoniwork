-- Cada bebida del día que pase de las que vienen con los platos se cobra.
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS precio_bebida_extra NUMERIC(12,2) NOT NULL DEFAULT 2000;
