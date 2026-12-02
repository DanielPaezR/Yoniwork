-- Fase 6: notificaciones al celular (Web Push) e Inicio con indicadores.

-- Ajustes generales guardados en la base (p. ej. las llaves de las
-- notificaciones, que se crean solas la primera vez).
CREATE TABLE ajustes (
  clave VARCHAR(60) PRIMARY KEY,
  valor TEXT NOT NULL
);

-- Cada celular que activó las notificaciones.
CREATE TABLE push_suscripciones (
  id SERIAL PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  dispositivo VARCHAR(120),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultimo_envio TIMESTAMPTZ
);
CREATE INDEX push_suscripciones_usuario_idx ON push_suscripciones (usuario_id);

-- Avisos programados ya enviados (resumen de la mañana, caja olvidada…),
-- para no repetirlos aunque el servidor se reinicie.
CREATE TABLE avisos_enviados (
  clave VARCHAR(120) PRIMARY KEY,
  enviado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Para las comparaciones de Inicio (ventas por día de cada negocio).
CREATE INDEX IF NOT EXISTS turnos_caja_negocio_fecha_idx ON turnos_caja (negocio_id, abierto_en DESC);
CREATE INDEX IF NOT EXISTS cuenta_pagos_cuenta_idx ON cuenta_pagos (cuenta_id);
