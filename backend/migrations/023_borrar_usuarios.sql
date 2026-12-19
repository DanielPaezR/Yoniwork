-- Usuarios borrados: si ya tienen historia (cuentas, caja, gastos…) no se
-- pueden quitar de la base sin dañar los registros, así que quedan marcados
-- como borrados, sin acceso y sin aparecer en la lista.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS borrado_en TIMESTAMPTZ;
