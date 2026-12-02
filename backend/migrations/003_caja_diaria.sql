-- Fase 2: caja del día.
--
-- Flujo: el encargado abre la caja con la base, vende por mesa, registra
-- los gastos que paga con la plata de la caja y al final cuenta el
-- efectivo. La base se queda en el negocio para el día siguiente; Yoni
-- recibe lo demás y, al confirmar que lo recibió, se crean solos los
-- movimientos de Finanzas (ventas por cuenta, gastos de caja y descuadre).

CREATE TABLE gastos_caja (
  id SERIAL PRIMARY KEY,
  turno_caja_id INT NOT NULL REFERENCES turnos_caja(id),
  monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  descripcion VARCHAR(200) NOT NULL,
  categoria_id INT REFERENCES categorias_movimiento(id),
  usuario_id INT REFERENCES usuarios(id),
  anulado BOOLEAN NOT NULL DEFAULT false,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  client_uuid UUID UNIQUE
);

-- Lo que el encargado dice que entrega (contado − base).
ALTER TABLE turnos_caja ADD COLUMN efectivo_entregado NUMERIC(14,2);

-- Para pagar una cuenta sin señal, el pago lleva su propio uuid.
ALTER TABLE cuenta_pagos ADD COLUMN client_uuid UUID UNIQUE;

INSERT INTO categorias_movimiento (nombre, tipo, icono, orden) VALUES
  ('Sobrante de caja', 'ingreso', 'scale', 8),
  ('Faltante de caja', 'egreso', 'scale', 11)
ON CONFLICT (nombre, tipo) DO NOTHING;

CREATE INDEX cuentas_mesa_turno_idx ON cuentas_mesa (turno_caja_id);
CREATE INDEX cuenta_items_cuenta_idx ON cuenta_items (cuenta_id);
