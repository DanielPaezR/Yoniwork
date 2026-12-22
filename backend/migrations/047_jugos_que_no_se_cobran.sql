-- Bebidas de más que vienen con el plato (lo marca quien atiende): no se cobran.
ALTER TABLE cuentas_mesa ADD COLUMN IF NOT EXISTS jugos_sin_cobrar INT NOT NULL DEFAULT 0;

-- Los platos fijos del menú de cada día (sopa de frijoles) traen bebida como
-- los demás, también si se piden desde la carta.
UPDATE menu_items SET incluye_bebida = true WHERE fijo_dia AND NOT incluye_bebida;
