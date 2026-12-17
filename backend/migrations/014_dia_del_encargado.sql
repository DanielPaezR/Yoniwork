-- El día del encargado: accesos de Sebastián, David y Laura, ciclo del menú
-- del día, tareas (las de todos los días y las que surgen) y lo que se
-- compra para el negocio y paga Yoni (legumbres, tienda de al lado…).

-- ---------- accesos ----------
-- clave_temporal = entró con la contraseña que le dieron; la app le sugiere cambiarla.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS clave_temporal BOOLEAN NOT NULL DEFAULT false;

INSERT INTO usuarios (nombre, usuario, password_hash, rol, negocio_id, clave_temporal)
SELECT 'Sebastián', 'sebas@elmirador.com', '$2a$10$0FufP7Grgk2jWSyhpEOKme5MNR6hww5ohKPRYRW24vi4exbbwLO3a', 'encargado', id, true
FROM negocios WHERE nombre ILIKE '%mirador%' ORDER BY id LIMIT 1
ON CONFLICT (usuario) DO NOTHING;

INSERT INTO usuarios (nombre, usuario, password_hash, rol, negocio_id, clave_temporal)
SELECT 'David', 'david@elmirador.com', '$2a$10$lEMkXSUzfidsnjteByOmBuXAuoexCzzcv9qDoA3NbWLITNHFBnxwy', 'encargado', id, true
FROM negocios WHERE nombre ILIKE '%mirador%' ORDER BY id LIMIT 1
ON CONFLICT (usuario) DO NOTHING;

INSERT INTO usuarios (nombre, usuario, password_hash, rol, negocio_id, clave_temporal)
SELECT 'Laura', 'laura@laestacion.com', '$2a$10$nlrg4aU1W2pE6mMEE.k/8ekeM/TYXnCaQGyVyCx0uo94soXNWCFcy', 'encargado', id, true
FROM negocios WHERE nombre ILIKE '%estaci%' ORDER BY id LIMIT 1
ON CONFLICT (usuario) DO NOTHING;

-- ---------- ciclo del menú del día ----------
-- Un ciclo activo por negocio: arranca en "inicio" y cada día que abren
-- avanza un día (los domingos se saltan si salta_domingo).
CREATE TABLE IF NOT EXISTS menu_ciclos (
  id             SERIAL PRIMARY KEY,
  negocio_id     INT NOT NULL REFERENCES negocios(id),
  inicio         DATE NOT NULL,
  salta_domingo  BOOLEAN NOT NULL DEFAULT false,
  activo         BOOLEAN NOT NULL DEFAULT true,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS menu_ciclos_activo ON menu_ciclos (negocio_id) WHERE activo;

-- platos = [{ "nombre": "Pollo sudado", "incluye": "arroz, papa, ensalada" }, …]
CREATE TABLE IF NOT EXISTS menu_ciclo_dias (
  ciclo_id INT NOT NULL REFERENCES menu_ciclos(id) ON DELETE CASCADE,
  dia      INT NOT NULL,
  platos   JSONB NOT NULL DEFAULT '[]',
  PRIMARY KEY (ciclo_id, dia)
);

-- ---------- tareas ----------
-- Las de todos los días (se marcan hechas cada día) …
CREATE TABLE IF NOT EXISTS tareas_rutina (
  id         SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  titulo     VARCHAR(120) NOT NULL,
  momento    VARCHAR(10) NOT NULL DEFAULT 'dia' CHECK (momento IN ('apertura', 'dia', 'cierre')),
  orden      INT NOT NULL DEFAULT 0,
  activo     BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS tareas_hechas (
  rutina_id  INT NOT NULL REFERENCES tareas_rutina(id),
  fecha      DATE NOT NULL,
  usuario_id INT REFERENCES usuarios(id),
  hecho_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (rutina_id, fecha)
);
-- … y las que van surgiendo (si no se hacen, siguen apareciendo).
CREATE TABLE IF NOT EXISTS tareas_sueltas (
  id          SERIAL PRIMARY KEY,
  negocio_id  INT NOT NULL REFERENCES negocios(id),
  fecha       DATE NOT NULL,
  titulo      VARCHAR(160) NOT NULL,
  hecho       BOOLEAN NOT NULL DEFAULT false,
  hecho_por   INT REFERENCES usuarios(id),
  hecho_en    TIMESTAMPTZ,
  creado_por  INT REFERENCES usuarios(id),
  client_uuid UUID UNIQUE,
  activo      BOOLEAN NOT NULL DEFAULT true,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tareas_sueltas_negocio ON tareas_sueltas (negocio_id, fecha) WHERE activo;

-- La rutina que contó Sebastián (17 dic 2026); se puede cambiar en la app.
INSERT INTO tareas_rutina (negocio_id, titulo, momento, orden)
SELECT n.id, t.titulo, t.momento, t.orden
FROM negocios n
CROSS JOIN (VALUES
  ('Pedir las legumbres del día (preguntar a las cocineras)', 'apertura', 1),
  ('Recoger las legumbres', 'apertura', 2),
  ('Organizar la bodega', 'apertura', 3),
  ('Revisar la nevera y resurtir', 'apertura', 4),
  ('Mesas con ají, sal, palillos y servilletas', 'apertura', 5),
  ('Empacar los cubiertos en bolsas de papel', 'cierre', 1),
  ('Limpiar las mesas', 'cierre', 2),
  ('Barrer y trapear', 'cierre', 3),
  ('Cerrar la caja y entregarle a Yoni', 'cierre', 4)
) AS t(titulo, momento, orden)
WHERE n.nombre ILIKE '%mirador%'
  AND NOT EXISTS (SELECT 1 FROM tareas_rutina r WHERE r.negocio_id = n.id);

-- ---------- compras que paga Yoni ----------
CREATE TABLE IF NOT EXISTS compras_negocio (
  id            SERIAL PRIMARY KEY,
  negocio_id    INT NOT NULL REFERENCES negocios(id),
  fecha         DATE NOT NULL,
  concepto      VARCHAR(12) NOT NULL CHECK (concepto IN ('legumbres', 'tienda', 'mercancia', 'otro')),
  detalle       VARCHAR(200),
  valor         NUMERIC(14,2) NOT NULL CHECK (valor >= 0),
  pagado        BOOLEAN NOT NULL DEFAULT false,
  pagado_en     TIMESTAMPTZ,
  registrado_por INT REFERENCES usuarios(id),
  client_uuid   UUID UNIQUE,
  activo        BOOLEAN NOT NULL DEFAULT true,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS compras_negocio_fecha ON compras_negocio (negocio_id, fecha) WHERE activo;

-- Platos que se compran afuera y se revenden (el café): lo que cuesta allá.
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS costo_afuera NUMERIC(14,2);
