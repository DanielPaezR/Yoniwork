-- La jarra equivale a 6 vasos: reemplaza los que traen los platos. Pedida de
-- más se cobra a este precio (0 = no se cobra).
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS precio_jarra_extra NUMERIC(12,2) NOT NULL DEFAULT 6000;
