-- Esquema inicial de YoniWork. Dinero en pesos (NUMERIC), fechas en UTC
-- (TIMESTAMPTZ) y mostradas en hora de Colombia. Las tablas que reciben
-- escrituras sin conexión llevan client_uuid UNIQUE para no duplicar
-- cuando la cola del celular se reenvía.

-- ==================== NEGOCIOS Y USUARIOS ====================
CREATE TABLE negocios (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('restaurante', 'discoteca', 'pizzeria', 'otro')),
  color VARCHAR(9) NOT NULL DEFAULT '#6b5cff',
  base_caja_sugerida NUMERIC(14,2) NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE usuarios (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  usuario VARCHAR(60) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  rol VARCHAR(20) NOT NULL CHECK (rol IN ('admin', 'encargado', 'mesero', 'barra')),
  negocio_id INT REFERENCES negocios(id), -- NULL = todos (admin)
  activo BOOLEAN NOT NULL DEFAULT true,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ==================== FINANZAS ====================
CREATE TABLE cuentas_dinero (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(60) NOT NULL,
  tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('efectivo', 'nequi', 'banco', 'otro')),
  saldo_inicial NUMERIC(14,2) NOT NULL DEFAULT 0,
  color VARCHAR(9) NOT NULL DEFAULT '#888888',
  orden INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE categorias_movimiento (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(60) NOT NULL,
  tipo VARCHAR(10) NOT NULL CHECK (tipo IN ('ingreso', 'egreso')),
  icono VARCHAR(40),
  orden INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (nombre, tipo)
);

-- ==================== PROVEEDORES E INVENTARIO ====================
CREATE TABLE proveedores (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  nombre VARCHAR(100) NOT NULL,
  contacto VARCHAR(100),
  telefono VARCHAR(30),
  -- Ciclo: cada N días (8 por defecto) o 'cuando_se_acabe'
  modo_pedido VARCHAR(20) NOT NULL DEFAULT 'ciclo' CHECK (modo_pedido IN ('ciclo', 'cuando_se_acabe')),
  cada_dias INT NOT NULL DEFAULT 8,
  dias_entrega INT NOT NULL DEFAULT 1,
  dias_credito INT NOT NULL DEFAULT 0, -- 0 = contra entrega
  notas TEXT,
  activo BOOLEAN NOT NULL DEFAULT true
);

-- Insumo: lo que se cuenta en el inventario. Se cuenta en unidad_base
-- (und, kg, g, l, ml…) y se compra en unidad_compra (caja, bulto, paca…);
-- factor_compra = cuántas unidades base trae una unidad de compra.
CREATE TABLE insumos (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  proveedor_id INT REFERENCES proveedores(id),
  nombre VARCHAR(100) NOT NULL,
  categoria VARCHAR(60),
  unidad_base VARCHAR(15) NOT NULL DEFAULT 'und',
  unidad_compra VARCHAR(20) NOT NULL DEFAULT 'und',
  factor_compra NUMERIC(12,3) NOT NULL DEFAULT 1 CHECK (factor_compra > 0),
  stock_minimo NUMERIC(12,3) NOT NULL DEFAULT 0,
  precio_compra NUMERIC(14,2), -- por unidad de compra
  activo BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE conteos_inventario (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  fecha TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id INT REFERENCES usuarios(id),
  notas TEXT,
  client_uuid UUID UNIQUE
);

CREATE TABLE conteo_detalle (
  conteo_id INT NOT NULL REFERENCES conteos_inventario(id) ON DELETE CASCADE,
  insumo_id INT NOT NULL REFERENCES insumos(id),
  cantidad NUMERIC(12,3) NOT NULL, -- en unidad_base
  PRIMARY KEY (conteo_id, insumo_id)
);

CREATE TABLE pedidos_proveedor (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  proveedor_id INT NOT NULL REFERENCES proveedores(id),
  estado VARCHAR(15) NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'pedido', 'recibido', 'cancelado')),
  fecha_pedido TIMESTAMPTZ,
  fecha_recibido TIMESTAMPTZ,
  fecha_limite_pago DATE,
  total NUMERIC(14,2) NOT NULL DEFAULT 0,
  pagado BOOLEAN NOT NULL DEFAULT false,
  notas TEXT,
  usuario_id INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE pedido_detalle (
  id SERIAL PRIMARY KEY,
  pedido_id INT NOT NULL REFERENCES pedidos_proveedor(id) ON DELETE CASCADE,
  insumo_id INT NOT NULL REFERENCES insumos(id),
  cantidad_compra NUMERIC(12,3) NOT NULL,      -- en unidad_compra
  cantidad_recibida NUMERIC(12,3),             -- en unidad_compra
  precio_unitario NUMERIC(14,2) NOT NULL DEFAULT 0
);

-- ==================== EMPLEADOS ====================
CREATE TABLE empleados (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  telefono VARCHAR(30),
  cargo VARCHAR(60),
  negocio_id INT REFERENCES negocios(id), -- negocio principal
  color VARCHAR(9) NOT NULL DEFAULT '#4f9dff',
  forma_pago VARCHAR(15) NOT NULL DEFAULT 'quincenal' CHECK (forma_pago IN ('por_turno', 'semanal', 'quincenal', 'mensual')),
  valor_pago NUMERIC(14,2) NOT NULL DEFAULT 0, -- por turno o por periodo
  usuario_id INT REFERENCES usuarios(id),
  activo BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE turnos (
  id SERIAL PRIMARY KEY,
  empleado_id INT NOT NULL REFERENCES empleados(id) ON DELETE CASCADE,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  fecha DATE NOT NULL,
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL, -- si es menor que inicio, termina al día siguiente
  nota VARCHAR(200)
);
CREATE INDEX turnos_fecha_idx ON turnos (fecha);

CREATE TABLE pagos_empleado (
  id SERIAL PRIMARY KEY,
  empleado_id INT NOT NULL REFERENCES empleados(id),
  periodo_desde DATE,
  periodo_hasta DATE,
  monto NUMERIC(14,2) NOT NULL,
  fecha_pago TIMESTAMPTZ NOT NULL DEFAULT now(),
  notas TEXT
);

-- ==================== MENÚ, MESAS Y CUENTAS ====================
CREATE TABLE menu_categorias (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  nombre VARCHAR(60) NOT NULL,
  destino VARCHAR(10) NOT NULL DEFAULT 'cocina' CHECK (destino IN ('cocina', 'barra')),
  orden INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE menu_items (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  categoria_id INT REFERENCES menu_categorias(id),
  nombre VARCHAR(100) NOT NULL,
  descripcion TEXT,
  precio NUMERIC(14,2) NOT NULL,
  foto_url TEXT,
  disponible BOOLEAN NOT NULL DEFAULT true,
  visible_publico BOOLEAN NOT NULL DEFAULT true,
  orden INT NOT NULL DEFAULT 0,
  activo BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE mesas (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  nombre VARCHAR(30) NOT NULL,
  zona VARCHAR(40),
  capacidad INT,
  qr_token VARCHAR(40) NOT NULL UNIQUE DEFAULT md5(random()::text),
  activo BOOLEAN NOT NULL DEFAULT true
);

-- Turno de caja = un día de operación de un negocio (apertura con base,
-- cierre con conteo y entrega de cuentas).
CREATE TABLE turnos_caja (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  abierto_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  abierto_por INT REFERENCES usuarios(id),
  base_inicial NUMERIC(14,2) NOT NULL DEFAULT 0,
  cerrado_en TIMESTAMPTZ,
  cerrado_por INT REFERENCES usuarios(id),
  efectivo_contado NUMERIC(14,2),
  efectivo_esperado NUMERIC(14,2),
  base_que_queda NUMERIC(14,2), -- lo que se deja en caja para el otro día
  notas_cierre TEXT,
  recibido_por INT REFERENCES usuarios(id), -- Yoni confirma la entrega
  recibido_en TIMESTAMPTZ,
  estado VARCHAR(10) NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto', 'cerrado', 'recibido')),
  client_uuid UUID UNIQUE
);
CREATE UNIQUE INDEX turno_caja_abierto_unico ON turnos_caja (negocio_id) WHERE estado = 'abierto';

CREATE TABLE cuentas_mesa (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  turno_caja_id INT REFERENCES turnos_caja(id),
  mesa_id INT REFERENCES mesas(id), -- NULL = venta en barra / para llevar
  nombre VARCHAR(60), -- "Barra", "Juan", etc.
  estado VARCHAR(10) NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta', 'pagada', 'anulada')),
  abierta_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrada_en TIMESTAMPTZ,
  usuario_id INT REFERENCES usuarios(id),
  propina NUMERIC(14,2) NOT NULL DEFAULT 0,
  descuento NUMERIC(14,2) NOT NULL DEFAULT 0,
  client_uuid UUID UNIQUE
);

CREATE TABLE cuenta_items (
  id SERIAL PRIMARY KEY,
  cuenta_id INT NOT NULL REFERENCES cuentas_mesa(id) ON DELETE CASCADE,
  menu_item_id INT REFERENCES menu_items(id),
  nombre VARCHAR(100) NOT NULL, -- copia, por si el menú cambia
  precio NUMERIC(14,2) NOT NULL,
  cantidad INT NOT NULL DEFAULT 1 CHECK (cantidad > 0),
  notas VARCHAR(200),
  estado VARCHAR(12) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('por_confirmar', 'pendiente', 'listo', 'entregado', 'anulado')),
  origen VARCHAR(10) NOT NULL DEFAULT 'personal' CHECK (origen IN ('personal', 'qr')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  client_uuid UUID UNIQUE
);

CREATE TABLE cuenta_pagos (
  id SERIAL PRIMARY KEY,
  cuenta_id INT NOT NULL REFERENCES cuentas_mesa(id) ON DELETE CASCADE,
  metodo VARCHAR(15) NOT NULL CHECK (metodo IN ('efectivo', 'tarjeta', 'transferencia')),
  monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ==================== DISCOTECA: EVENTOS Y RESERVAS ====================
CREATE TABLE eventos (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  nombre VARCHAR(100) NOT NULL,
  fecha DATE NOT NULL,
  descripcion TEXT,
  cover NUMERIC(14,2),
  activo BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE reservas (
  id SERIAL PRIMARY KEY,
  negocio_id INT NOT NULL REFERENCES negocios(id),
  evento_id INT REFERENCES eventos(id),
  mesa_id INT REFERENCES mesas(id),
  fecha DATE NOT NULL,
  hora TIME,
  cliente_nombre VARCHAR(100) NOT NULL,
  cliente_telefono VARCHAR(30),
  personas INT,
  anticipo NUMERIC(14,2) NOT NULL DEFAULT 0,
  estado VARCHAR(12) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'confirmada', 'llego', 'no_llego', 'cancelada')),
  notas TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ==================== MOVIMIENTOS (al final: referencia todo lo anterior) ====================
CREATE TABLE movimientos (
  id SERIAL PRIMARY KEY,
  tipo VARCHAR(10) NOT NULL CHECK (tipo IN ('ingreso', 'egreso', 'traslado')),
  monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  fecha TIMESTAMPTZ NOT NULL DEFAULT now(),
  cuenta_id INT NOT NULL REFERENCES cuentas_dinero(id),          -- de dónde sale / a dónde entra
  cuenta_destino_id INT REFERENCES cuentas_dinero(id),           -- solo traslados
  negocio_id INT REFERENCES negocios(id),                        -- NULL = personal / general
  categoria_id INT REFERENCES categorias_movimiento(id),
  descripcion VARCHAR(200),
  -- Origen automático (si lo generó otro módulo)
  turno_caja_id INT REFERENCES turnos_caja(id),
  pedido_proveedor_id INT REFERENCES pedidos_proveedor(id),
  pago_empleado_id INT REFERENCES pagos_empleado(id),
  reserva_id INT REFERENCES reservas(id),
  usuario_id INT REFERENCES usuarios(id),
  anulado BOOLEAN NOT NULL DEFAULT false,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  client_uuid UUID UNIQUE,
  CHECK ((tipo = 'traslado') = (cuenta_destino_id IS NOT NULL)),
  CHECK (cuenta_destino_id IS NULL OR cuenta_destino_id <> cuenta_id)
);
CREATE INDEX movimientos_fecha_idx ON movimientos (fecha DESC);

-- ==================== DATOS INICIALES ====================
INSERT INTO negocios (nombre, tipo, color, base_caja_sugerida) VALUES
  ('Restaurante', 'restaurante', '#f08a3c', 0),
  ('Discoteca', 'discoteca', '#a35cff', 300000);

INSERT INTO cuentas_dinero (nombre, tipo, color, orden) VALUES
  ('Efectivo', 'efectivo', '#2fbf71', 1),
  ('Nequi', 'nequi', '#e0218a', 2),
  ('Bancolombia', 'banco', '#fdda24', 3);

INSERT INTO categorias_movimiento (nombre, tipo, icono, orden) VALUES
  ('Ventas del día', 'ingreso', 'banknote', 1),
  ('Reservas / anticipos', 'ingreso', 'calendar-check', 2),
  ('Aporte de socio', 'ingreso', 'handshake', 3),
  ('Otro ingreso', 'ingreso', 'plus-circle', 9),
  ('Proveedores', 'egreso', 'truck', 1),
  ('Nómina', 'egreso', 'users', 2),
  ('Arriendo', 'egreso', 'home', 3),
  ('Servicios públicos', 'egreso', 'zap', 4),
  ('Mantenimiento', 'egreso', 'wrench', 5),
  ('Publicidad y eventos', 'egreso', 'megaphone', 6),
  ('Impuestos', 'egreso', 'landmark', 7),
  ('Gastos de caja', 'egreso', 'shopping-bag', 8),
  ('Retiro de socio', 'egreso', 'log-out', 9),
  ('Otro gasto', 'egreso', 'minus-circle', 10);
