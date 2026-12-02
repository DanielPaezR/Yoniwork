-- Fase 4: personal, cronograma y nómina.

-- Desde cuándo trabaja (los turnos fijos y la primera quincena arrancan ahí).
ALTER TABLE empleados ADD COLUMN fecha_inicio DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Bogota')::date);
ALTER TABLE empleados ADD COLUMN creado_en TIMESTAMPTZ NOT NULL DEFAULT now();

-- Turnos: se pueden crear sin señal (client_uuid). Los que salen del
-- horario fijo quedan con origen 'fijo'; si se mueven pasan a 'manual'.
-- Los de pago por turno se marcan con el pago que los cubrió.
ALTER TABLE pagos_empleado ADD COLUMN negocio_id INT REFERENCES negocios(id);
ALTER TABLE pagos_empleado ADD COLUMN gasto_caja_id INT REFERENCES gastos_caja(id);
ALTER TABLE pagos_empleado ADD COLUMN cuenta_id INT REFERENCES cuentas_dinero(id);
ALTER TABLE pagos_empleado ADD COLUMN turnos INT;
ALTER TABLE pagos_empleado ADD COLUMN usuario_id INT REFERENCES usuarios(id);
ALTER TABLE pagos_empleado ADD COLUMN anulado BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE pagos_empleado ADD COLUMN client_uuid UUID UNIQUE;

ALTER TABLE turnos ADD COLUMN client_uuid UUID UNIQUE;
ALTER TABLE turnos ADD COLUMN origen VARCHAR(10) NOT NULL DEFAULT 'manual' CHECK (origen IN ('manual', 'fijo'));
ALTER TABLE turnos ADD COLUMN pago_id INT REFERENCES pagos_empleado(id);

-- Semanas que ya se llenaron con los horarios fijos: así un turno fijo que
-- se borra no vuelve a aparecer solo.
CREATE TABLE semanas_generadas (
  negocio_id INT NOT NULL REFERENCES negocios(id),
  lunes DATE NOT NULL,
  PRIMARY KEY (negocio_id, lunes)
);

-- Pagos hechos con la plata de la caja: al recibir la caja quedan ligados.
ALTER TABLE gastos_caja ADD COLUMN pago_empleado_id INT REFERENCES pagos_empleado(id);

CREATE INDEX turnos_negocio_fecha_idx ON turnos (negocio_id, fecha);
CREATE INDEX turnos_empleado_fecha_idx ON turnos (empleado_id, fecha);
CREATE INDEX horarios_fijos_empleado_idx ON horarios_fijos (empleado_id);
CREATE INDEX pagos_empleado_empleado_idx ON pagos_empleado (empleado_id, periodo_hasta);
