-- Para llevar: toda la cuenta (cliente que espera en el mostrador o mesa que
-- pide empacar todo) o un plato suelto (va en opciones.llevar).
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS para_llevar BOOLEAN NOT NULL DEFAULT false;

-- Cambios del personal en un plato que ya está en la cocina: qué era antes,
-- y cuándo se quitó (la cocina lo ve tachado un rato en vez de desaparecer).
ALTER TABLE cuenta_items ADD COLUMN IF NOT EXISTS cambio VARCHAR(200);
ALTER TABLE cuenta_items ADD COLUMN IF NOT EXISTS anulado_en TIMESTAMPTZ;

-- Yoni no quiere pedidos desde la carta del local: el QR de la mesa queda
-- solo para ver. Llamar al mesero / pedir la cuenta se separa en su propio
-- interruptor (queda como estaba). Los pedidos de clientes llegan solo por
-- el enlace de domicilios.
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS llamar_qr BOOLEAN NOT NULL DEFAULT false;
UPDATE negocios SET llamar_qr = pedidos_qr;
UPDATE negocios SET pedidos_qr = false;
