-- Un cierre sin ventas ni gastos (abrieron y cerraron por error) se puede
-- quitar: no se borra, deja de salir y sus movimientos quedan anulados.
ALTER TABLE turnos_caja ADD COLUMN descartado BOOLEAN NOT NULL DEFAULT false;
