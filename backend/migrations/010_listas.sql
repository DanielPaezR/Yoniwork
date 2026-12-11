-- Listas de cosas por conseguir o por hacer, una por actividad
-- (ej. "Quince de Valentina"). Pueden ir enlazadas a un compromiso de la agenda.
CREATE TABLE IF NOT EXISTS listas (
  id             SERIAL PRIMARY KEY,
  usuario_id     INTEGER NOT NULL REFERENCES usuarios(id),
  titulo         VARCHAR(120) NOT NULL,
  emoji          VARCHAR(16),
  fecha          DATE,
  compromiso_id  INTEGER REFERENCES compromisos(id),
  archivada      BOOLEAN NOT NULL DEFAULT false,
  client_uuid    UUID UNIQUE,
  activo         BOOLEAN NOT NULL DEFAULT true,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS listas_usuario ON listas (usuario_id) WHERE activo;

CREATE TABLE IF NOT EXISTS lista_items (
  id          SERIAL PRIMARY KEY,
  lista_id    INTEGER NOT NULL REFERENCES listas(id),
  texto       VARCHAR(200) NOT NULL,
  hecho       BOOLEAN NOT NULL DEFAULT false,
  hecho_en    TIMESTAMPTZ,
  orden       INTEGER NOT NULL DEFAULT 0,
  client_uuid UUID UNIQUE,
  activo      BOOLEAN NOT NULL DEFAULT true,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lista_items_lista ON lista_items (lista_id) WHERE activo;
