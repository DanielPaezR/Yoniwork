-- Enlace para compartir una lista con quienes están en la actividad: pueden
-- pedir cosas (le llegan a Yoni) y, si él lo permite, marcar lo que consiguen.
ALTER TABLE listas ADD COLUMN IF NOT EXISTS token VARCHAR(40) UNIQUE;
ALTER TABLE listas ADD COLUMN IF NOT EXISTS permiso VARCHAR(10) NOT NULL DEFAULT 'pedir';
ALTER TABLE lista_items ADD COLUMN IF NOT EXISTS pedido_por VARCHAR(60);
ALTER TABLE lista_items ADD COLUMN IF NOT EXISTS hecho_por VARCHAR(60);
ALTER TABLE lista_items ADD COLUMN IF NOT EXISTS visto BOOLEAN NOT NULL DEFAULT true;
