-- A dónde llegan las transferencias de cada negocio (así lo maneja Yoni):
-- las del restaurante a Bancolombia y las de la discoteca a Nequi. Ya no se
-- escoge al cobrar. Lo que ya se cobró queda en la cuenta que tenía.
UPDATE cuentas_dinero SET negocio_id = (SELECT id FROM negocios WHERE tipo = 'restaurante' ORDER BY id LIMIT 1) WHERE tipo = 'banco';
UPDATE cuentas_dinero SET negocio_id = (SELECT id FROM negocios WHERE tipo = 'discoteca' ORDER BY id LIMIT 1) WHERE tipo = 'nequi';

-- Fotos del comprobante de una transferencia (puede haber varias por cuenta).
CREATE TABLE IF NOT EXISTS comprobantes_pago (
  id SERIAL PRIMARY KEY,
  cuenta_id INT NOT NULL REFERENCES cuentas_mesa(id) ON DELETE CASCADE,
  client_uuid UUID UNIQUE,
  imagen BYTEA NOT NULL,
  tipo VARCHAR(20) NOT NULL,
  usuario_id INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS comprobantes_pago_cuenta ON comprobantes_pago (cuenta_id);
