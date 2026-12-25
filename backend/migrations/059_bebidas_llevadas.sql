-- Cuántas bebidas de las que van con los platos ya se llevaron a la mesa:
-- { "Jugo del día": 3 }. Las de la carta (gaseosas) se marcan en su línea.
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS bebidas_llevadas JSONB NOT NULL DEFAULT '{}';
