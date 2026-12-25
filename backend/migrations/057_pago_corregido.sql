-- Yoni puede pasar a transferencia lo que se cobró como efectivo por error (y
-- al revés). Queda quién lo cambió y cuándo.
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS pago_corregido_por INT REFERENCES usuarios(id);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS pago_corregido_en TIMESTAMPTZ;
