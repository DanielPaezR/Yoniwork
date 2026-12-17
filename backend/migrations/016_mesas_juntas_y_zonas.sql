-- Mesas armadas con mesas de 80×80 juntas (de a 1, 2, 3…), formas para la
-- discoteca y zonas pintadas sobre un solo plano general del negocio.

-- Cuántas celdas (mesas de 80×80) ocupa cada mesa: de ancho y de fondo.
ALTER TABLE mesas ADD COLUMN IF NOT EXISTS celdas_ancho INT NOT NULL DEFAULT 1;
ALTER TABLE mesas ADD COLUMN IF NOT EXISTS celdas_alto INT NOT NULL DEFAULT 1;
UPDATE mesas SET celdas_ancho = 2, forma = 'cuadrada' WHERE forma = 'larga';
UPDATE mesas SET celdas_alto = 2, forma = 'cuadrada' WHERE forma = 'alta';

-- Qué celda del plano es de qué zona (VIP, barra…). Sin fila = zona general.
CREATE TABLE IF NOT EXISTS plano_zona_celdas (
  negocio_id INT NOT NULL REFERENCES negocios(id),
  col        INT NOT NULL,
  fila       INT NOT NULL,
  zona_id    INT NOT NULL REFERENCES zonas(id),
  PRIMARY KEY (negocio_id, col, fila)
);

-- El ventilador está en el techo: no va en el plano.
DELETE FROM plano_elementos WHERE tipo = 'ventilador';
