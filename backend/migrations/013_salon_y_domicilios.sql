-- Salón como lo ven en El Mirador: mesas con nombre por lo que tienen cerca
-- ("Loro", "Ventana 1"), cosas del salón dibujadas en el plano para
-- ubicarse, mesas juntadas para grupos grandes y mesas por limpiar.
-- Domicilios por WhatsApp o por enlace, y el menú del día para enviarlo.

-- Cosas del salón que no son mesas: ventanas, postes, cuadros, ventilador,
-- barra, puerta… Solo sirven para ubicarse en el plano.
CREATE TABLE IF NOT EXISTS plano_elementos (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  zona_id INT REFERENCES zonas(id),
  tipo VARCHAR(12) NOT NULL,
  etiqueta VARCHAR(40),
  pos_x REAL NOT NULL DEFAULT 0,
  pos_y REAL NOT NULL DEFAULT 0,
  ancho REAL NOT NULL DEFAULT 10,
  alto REAL NOT NULL DEFAULT 4
);
CREATE INDEX IF NOT EXISTS plano_elementos_negocio_idx ON plano_elementos (negocio_id);

-- Grupo grande: la cuenta queda en una mesa y se le juntan otras.
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS mesas_unidas INT[] NOT NULL DEFAULT '{}';

-- Después de cobrar la mesa queda "por limpiar" hasta que la marcan.
ALTER TABLE mesas ADD COLUMN IF NOT EXISTS por_limpiar BOOLEAN NOT NULL DEFAULT false;

-- Domicilios: una cuenta sin mesa con los datos para llevarla.
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS tipo VARCHAR(10) NOT NULL DEFAULT 'mesa';
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS telefono VARCHAR(30);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS direccion VARCHAR(200);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS pago_previsto VARCHAR(15);
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS enviado_en TIMESTAMPTZ;
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS origen VARCHAR(10);

-- Enlace para pedir a domicilio (sin usuario ni clave).
ALTER TABLE negocios ADD COLUMN IF NOT EXISTS domicilio_token VARCHAR(40) UNIQUE;

-- Menú del día: lo escriben en la mañana y se copia para WhatsApp.
CREATE TABLE IF NOT EXISTS menu_dia (
  negocio_id INT NOT NULL REFERENCES negocios(id),
  fecha DATE NOT NULL,
  texto TEXT NOT NULL DEFAULT '',
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (negocio_id, fecha)
);
