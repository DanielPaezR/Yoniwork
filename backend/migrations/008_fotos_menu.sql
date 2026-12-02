-- Fotos de los platos. Van en la base de datos (el disco de Railway se borra
-- en cada despliegue) y aparte de menu_items para que la lista del menú siga
-- siendo liviana: el plato solo guarda la dirección de su foto (foto_url).
CREATE TABLE IF NOT EXISTS menu_fotos (
  item_id        INTEGER PRIMARY KEY REFERENCES menu_items(id) ON DELETE CASCADE,
  imagen         BYTEA NOT NULL,
  tipo           TEXT NOT NULL,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
