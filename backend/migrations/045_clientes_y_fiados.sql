-- Clientes de cada negocio y la cuenta de lo que deben.
CREATE TABLE IF NOT EXISTS clientes (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  nombre VARCHAR(80) NOT NULL,
  telefono VARCHAR(30),
  notas VARCHAR(300),
  activo BOOLEAN NOT NULL DEFAULT true,
  client_uuid UUID UNIQUE,
  creado_por INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS clientes_negocio_idx ON clientes (negocio_id) WHERE activo;

-- El saldo nunca se guarda: es la suma de lo fiado menos lo abonado.
--   fiado:  lo que quedó debiendo (de una cuenta, o una deuda de antes).
--   abono:  plata que pagó. Entra a la caja abierta (turno_caja_id) o, si la
--           recibió Yoni directamente, a Finanzas (movimiento_id).
--   ajuste: baja la deuda sin que entre plata (solo Yoni).
CREATE TABLE IF NOT EXISTS cliente_movimientos (
  id SERIAL PRIMARY KEY,
  cliente_id INT NOT NULL REFERENCES clientes(id),
  tipo VARCHAR(10) NOT NULL CHECK (tipo IN ('fiado', 'abono', 'ajuste')),
  monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  metodo VARCHAR(15) CHECK (metodo IN ('efectivo', 'tarjeta', 'transferencia')),
  cuenta_dinero_id INT REFERENCES cuentas_dinero(id),
  cuenta_id INT REFERENCES cuentas_mesa(id),
  turno_caja_id INT REFERENCES turnos_caja(id),
  movimiento_id INT REFERENCES movimientos(id),
  nota VARCHAR(200),
  usuario_id INT REFERENCES usuarios(id),
  anulado BOOLEAN NOT NULL DEFAULT false,
  anulado_por INT REFERENCES usuarios(id),
  client_uuid UUID UNIQUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((tipo = 'abono') = (metodo IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS cliente_movimientos_cliente_idx ON cliente_movimientos (cliente_id);
CREATE INDEX IF NOT EXISTS cliente_movimientos_turno_idx ON cliente_movimientos (turno_caja_id) WHERE turno_caja_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS cliente_movimientos_cuenta_idx ON cliente_movimientos (cuenta_id) WHERE cuenta_id IS NOT NULL;

ALTER TABLE cuenta_pagos DROP CONSTRAINT IF EXISTS cuenta_pagos_metodo_check;
ALTER TABLE cuenta_pagos ADD CONSTRAINT cuenta_pagos_metodo_check CHECK (metodo IN ('efectivo', 'tarjeta', 'transferencia', 'fiado'));

-- El comprobante puede ser de una cuenta o de un abono.
ALTER TABLE comprobantes_pago ALTER COLUMN cuenta_id DROP NOT NULL;
ALTER TABLE comprobantes_pago ADD COLUMN IF NOT EXISTS abono_id INT REFERENCES cliente_movimientos(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS comprobantes_pago_abono ON comprobantes_pago (abono_id) WHERE abono_id IS NOT NULL;

INSERT INTO categorias_movimiento (nombre, tipo, icono, orden) VALUES ('Abonos de clientes', 'ingreso', 'users', 4)
ON CONFLICT (nombre, tipo) DO NOTHING;
