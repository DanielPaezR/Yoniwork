-- Carta pública con diseño propio y zona de juegos para los clientes.

-- Enlace fijo de la carta (solo para ver, se comparte por WhatsApp o redes).
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS carta_token VARCHAR(40);
UPDATE negocios SET carta_token = substr(md5(random()::text || id::text || clock_timestamp()::text), 1, 14)
 WHERE carta_token IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS negocios_carta_token ON negocios (carta_token);

-- Diseño de la carta: eslogan, horario, dirección, redes, colores, mensaje.
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS carta JSONB NOT NULL DEFAULT '{}';

-- Portada y logo de la carta.
CREATE TABLE IF NOT EXISTS negocio_imagenes (
  negocio_id INT NOT NULL REFERENCES negocios(id),
  tipo VARCHAR(10) NOT NULL CHECK (tipo IN ('portada', 'logo')),
  imagen BYTEA NOT NULL,
  mime VARCHAR(40) NOT NULL,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (negocio_id, tipo)
);

-- Lo que dice la carta impresa de El Mirador.
UPDATE negocios SET carta = jsonb_build_object(
  'eslogan', 'Sabor de pueblo en el parque principal',
  'horario', 'Abierto todos los días de 7:30 a. m. a 8:00 p. m.',
  'direccion', 'Parque principal, Concepción, Antioquia',
  'telefono', '312 813 15 61',
  'whatsapp', '3128131561',
  'instagram', 'rte.el.mirador.concepcion',
  'facebook', 'restaurante el mirador concepción',
  'mensaje', 'Atendemos grupos y eventos',
  'tema', 'mirador'
)
WHERE carta = '{}' AND id = (
  SELECT id FROM negocios WHERE nombre ILIKE '%mirador%' ORDER BY id LIMIT 1
);

-- ==================== ZONA DE JUEGOS ====================
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS juegos_activos BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS premio_juegos JSONB NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS juego_puntajes (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  juego VARCHAR(30) NOT NULL,
  nombre VARCHAR(20) NOT NULL,
  avatar VARCHAR(16) NOT NULL,
  puntaje INT NOT NULL CHECK (puntaje > 0),
  duracion_seg INT NOT NULL DEFAULT 0,
  ip_hash VARCHAR(64),
  oculto BOOLEAN NOT NULL DEFAULT false,
  codigo VARCHAR(12),
  premio_canjeado_en TIMESTAMPTZ,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS juego_puntajes_podio ON juego_puntajes (negocio_id, juego, puntaje DESC);
CREATE INDEX IF NOT EXISTS juego_puntajes_fecha ON juego_puntajes (negocio_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS juego_puntajes_codigo ON juego_puntajes (negocio_id, codigo);

-- Salas para jugar tres en raya entre dos celulares.
CREATE TABLE IF NOT EXISTS juego_salas (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  codigo VARCHAR(8) NOT NULL UNIQUE,
  juego VARCHAR(30) NOT NULL,
  estado JSONB NOT NULL,
  jugador_x JSONB,
  jugador_o JSONB,
  version INT NOT NULL DEFAULT 1,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
