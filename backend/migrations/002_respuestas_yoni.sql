-- Ajustes con las respuestas de Yoni (2026-12-02).

-- Nombres reales de los negocios
UPDATE negocios SET nombre = 'El Mirador' WHERE tipo = 'restaurante' AND nombre = 'Restaurante';
UPDATE negocios SET nombre = 'La Estación' WHERE tipo = 'discoteca' AND nombre = 'Discoteca';

-- Cuentas ligadas a un negocio: Nequi es del restaurante y Bancolombia de
-- la discoteca. Efectivo va directo a Yoni (de todos). Los pagos con
-- tarjeta llegan a Bold.
ALTER TABLE cuentas_dinero ADD COLUMN negocio_id INT REFERENCES negocios(id);
ALTER TABLE cuentas_dinero DROP CONSTRAINT cuentas_dinero_tipo_check;
ALTER TABLE cuentas_dinero ADD CONSTRAINT cuentas_dinero_tipo_check
  CHECK (tipo IN ('efectivo', 'nequi', 'banco', 'datafono', 'otro'));

UPDATE cuentas_dinero SET negocio_id = (SELECT id FROM negocios WHERE tipo = 'restaurante' ORDER BY id LIMIT 1) WHERE tipo = 'nequi';
UPDATE cuentas_dinero SET negocio_id = (SELECT id FROM negocios WHERE tipo = 'discoteca' ORDER BY id LIMIT 1) WHERE tipo = 'banco';
INSERT INTO cuentas_dinero (nombre, tipo, color, orden) VALUES ('Bold', 'datafono', '#4f7cff', 4);

-- Pagos de una mesa: una transferencia puede llegar a Nequi o a
-- Bancolombia, así que se guarda a qué cuenta entró. Tarjeta → Bold.
ALTER TABLE cuenta_pagos ADD COLUMN cuenta_dinero_id INT REFERENCES cuentas_dinero(id);

-- Discoteca: las zonas tienen consumo mínimo por defecto y la reserva
-- guarda el suyo (puede cambiar por evento).
CREATE TABLE zonas (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  nombre VARCHAR(40) NOT NULL,
  consumo_minimo NUMERIC(14,2) NOT NULL DEFAULT 0,
  color VARCHAR(9) NOT NULL DEFAULT '#a35cff',
  orden INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (negocio_id, nombre)
);
ALTER TABLE mesas ADD COLUMN zona_id INT REFERENCES zonas(id);
ALTER TABLE mesas DROP COLUMN zona;
ALTER TABLE reservas ADD COLUMN consumo_minimo NUMERIC(14,2) NOT NULL DEFAULT 0;
-- El cover es opcional por evento (eventos.cover NULL = sin cover)
ALTER TABLE eventos ADD COLUMN cobra_cover BOOLEAN NOT NULL DEFAULT false;

-- Personal: la mayoría tiene horario fijo; con él se llena la semana sola
-- y luego se ajusta arrastrando turnos. Los demás se asignan a mano.
CREATE TABLE horarios_fijos (
  id SERIAL PRIMARY KEY,
  empleado_id INT NOT NULL REFERENCES empleados(id) ON DELETE CASCADE,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 1 AND 7), -- 1 = lunes
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL
);
ALTER TABLE empleados ADD COLUMN horario_fijo BOOLEAN NOT NULL DEFAULT true;

-- Proveedores: se paga contra entrega o a crédito (dias_credito > 0);
-- el pedido recibido calcula su fecha_limite_pago con eso.
