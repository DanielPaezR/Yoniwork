-- Bebidas que siempre se pueden escoger con los platos que incluyen bebida,
-- además de la del día (en El Mirador: guandolo). Si ese día no escribieron
-- jugos, se ofrece "Jugo del día" + estas.
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS bebidas_fijas JSONB NOT NULL DEFAULT '[]'::jsonb;
UPDATE negocios SET bebidas_fijas = '["Guandolo"]'::jsonb
 WHERE nombre ILIKE '%mirador%' AND bebidas_fijas = '[]'::jsonb;
