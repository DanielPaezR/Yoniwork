-- Agenda de Yoni: reuniones, eventos, pagos, pendientes y otros compromisos.
CREATE TABLE IF NOT EXISTS compromisos (
  id             SERIAL PRIMARY KEY,
  usuario_id     INTEGER NOT NULL REFERENCES usuarios(id),
  tipo           VARCHAR(12) NOT NULL DEFAULT 'reunion'
                 CHECK (tipo IN ('reunion', 'evento', 'pago', 'pendiente', 'otro')),
  titulo         VARCHAR(120) NOT NULL,
  fecha          DATE NOT NULL,
  hora_inicio    TIME,             -- sin hora = todo el día
  hora_fin       TIME,
  lugar          VARCHAR(160),
  notas          TEXT,
  monto          NUMERIC(14,2),    -- para pagos
  negocio_id     INTEGER REFERENCES negocios(id),
  recordar_min   INTEGER,          -- avisar N minutos antes (NULL = no avisar)
  hecho          BOOLEAN NOT NULL DEFAULT false,
  hecho_en       TIMESTAMPTZ,
  serie_uuid     UUID,             -- los que se repiten comparten serie
  client_uuid    UUID UNIQUE,
  activo         BOOLEAN NOT NULL DEFAULT true,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS compromisos_fecha ON compromisos (usuario_id, fecha) WHERE activo;
