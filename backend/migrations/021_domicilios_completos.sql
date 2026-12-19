-- Datos completos del domicilio: barrio o vereda, punto de referencia, con
-- cuánto paga (para llevar las vueltas), para cuándo lo quiere, notas y si
-- lo recoge en el local.
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS barrio VARCHAR(80);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS referencia VARCHAR(200);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS paga_con NUMERIC(14,2);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS para_cuando VARCHAR(30);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS notas_domicilio VARCHAR(200);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS entrega VARCHAR(10) NOT NULL DEFAULT 'domicilio';

-- Las notas viejas se habían pegado a la dirección entre paréntesis: se dejan así.
