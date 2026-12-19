-- Quién anuló una cuenta y por qué (el mesero también puede anular cuentas
-- con platos; queda el motivo y le llega un aviso al encargado y a Yoni).
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS anulada_por INT REFERENCES usuarios(id);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS motivo_anulacion TEXT;
