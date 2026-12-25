-- Que se pueda agotar una sola carne (o sabor) sin quitar todo el plato.
ALTER TABLE menu_presentaciones ADD COLUMN IF NOT EXISTS agotado BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE menu_ingredientes ADD COLUMN IF NOT EXISTS agotado BOOLEAN NOT NULL DEFAULT false;
