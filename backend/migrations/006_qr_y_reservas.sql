-- Fase 5: menú QR por mesa, pedidos a barra/cocina, eventos y reservas.

-- 'por_confirmar' no cabía en el estado original.
ALTER TABLE cuenta_items ALTER COLUMN estado TYPE VARCHAR(15);

-- En qué negocios el cliente puede pedir desde el QR (en los demás solo ve la carta).
ALTER TABLE negocios ADD COLUMN pedidos_qr BOOLEAN NOT NULL DEFAULT false;
UPDATE negocios SET pedidos_qr = true WHERE tipo = 'discoteca';

-- El cliente en la mesa llama al mesero o pide la cuenta.
CREATE TABLE llamados (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  mesa_id INT NOT NULL REFERENCES mesas(id),
  motivo VARCHAR(10) NOT NULL CHECK (motivo IN ('mesero', 'cuenta')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  atendido_en TIMESTAMPTZ,
  atendido_por INT REFERENCES usuarios(id)
);
CREATE INDEX llamados_pendientes_idx ON llamados (negocio_id) WHERE atendido_en IS NULL;
CREATE INDEX cuenta_items_activos_idx ON cuenta_items (estado) WHERE estado IN ('por_confirmar', 'pendiente', 'listo');

-- Covers vendidos en la caja quedan ligados al evento.
ALTER TABLE cuenta_items ADD COLUMN evento_id INT REFERENCES eventos(id);
ALTER TABLE cuenta_items ADD COLUMN listo_en TIMESTAMPTZ;

-- Cuenta abierta al llegar una reserva: lleva su consumo mínimo y el
-- anticipo ya pagado (que se descuenta al cobrar).
ALTER TABLE cuentas_mesa ADD COLUMN reserva_id INT REFERENCES reservas(id);
ALTER TABLE cuentas_mesa ADD COLUMN anticipo NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE cuentas_mesa ADD COLUMN consumo_minimo NUMERIC(14,2) NOT NULL DEFAULT 0;

ALTER TABLE eventos ADD COLUMN hora TIME;
ALTER TABLE eventos ADD COLUMN creado_en TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE reservas ADD COLUMN usuario_id INT REFERENCES usuarios(id);
CREATE INDEX reservas_fecha_idx ON reservas (negocio_id, fecha);
CREATE INDEX eventos_fecha_idx ON eventos (negocio_id, fecha);
