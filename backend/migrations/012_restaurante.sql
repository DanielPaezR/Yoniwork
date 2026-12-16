-- Restaurante: presentaciones e ingredientes de cada plato, comandas a la
-- cocina, plano de mesas y pantalla de cocina por enlace.

-- Presentaciones: "Normal $25.000", "Media $18.000". Si un plato no tiene,
-- se vende con su precio de siempre.
CREATE TABLE IF NOT EXISTS menu_presentaciones (
  id SERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  nombre VARCHAR(60) NOT NULL,
  precio NUMERIC(14,2) NOT NULL CHECK (precio >= 0),
  orden INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS menu_presentaciones_item_idx ON menu_presentaciones (item_id) WHERE activo;

-- Ingredientes: los que trae y se pueden quitar ("sin cebolla") y las
-- adiciones que se cobran aparte ("+ huevo $2.000"). presentaciones = en
-- cuáles aplica (NULL = en todas).
CREATE TABLE IF NOT EXISTS menu_ingredientes (
  id SERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  nombre VARCHAR(60) NOT NULL,
  tipo VARCHAR(8) NOT NULL DEFAULT 'quitar' CHECK (tipo IN ('quitar', 'extra')),
  precio NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (precio >= 0),
  presentaciones INT[],
  orden INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS menu_ingredientes_item_idx ON menu_ingredientes (item_id) WHERE activo;

-- Comanda = lo que el mesero manda junto a la cocina (el "papelito").
CREATE TABLE IF NOT EXISTS comandas (
  id SERIAL PRIMARY KEY,
  cuenta_id INT NOT NULL REFERENCES cuentas_mesa(id) ON DELETE CASCADE,
  turno_caja_id INT REFERENCES turnos_caja(id),
  numero INT NOT NULL,
  usuario_id INT REFERENCES usuarios(id),
  origen VARCHAR(10) NOT NULL DEFAULT 'personal',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  client_uuid UUID UNIQUE
);
CREATE INDEX IF NOT EXISTS comandas_turno_idx ON comandas (turno_caja_id);

ALTER TABLE cuenta_items ADD COLUMN IF NOT EXISTS comanda_id INT REFERENCES comandas(id);
ALTER TABLE cuenta_items ADD COLUMN IF NOT EXISTS presentacion_id INT REFERENCES menu_presentaciones(id);
-- { presentacion: "Media", sin: ["Cebolla"], extras: [{ nombre, precio }] }
ALTER TABLE cuenta_items ADD COLUMN IF NOT EXISTS opciones JSONB;
-- Para quién en la mesa (1, 2, 3…): así cada plato va con su bebida.
ALTER TABLE cuenta_items ADD COLUMN IF NOT EXISTS puesto SMALLINT;
ALTER TABLE cuenta_items ADD COLUMN IF NOT EXISTS entregado_en TIMESTAMPTZ;

-- Plano: posición y tamaño de cada mesa en % del plano.
ALTER TABLE mesas ADD COLUMN IF NOT EXISTS pos_x REAL;
ALTER TABLE mesas ADD COLUMN IF NOT EXISTS pos_y REAL;
ALTER TABLE mesas ADD COLUMN IF NOT EXISTS ancho REAL;
ALTER TABLE mesas ADD COLUMN IF NOT EXISTS alto REAL;
ALTER TABLE mesas ADD COLUMN IF NOT EXISTS forma VARCHAR(10) NOT NULL DEFAULT 'cuadrada';

-- Pantalla de cocina: se abre con un enlace secreto, sin usuario ni clave.
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS cocina_token VARCHAR(40) UNIQUE;
