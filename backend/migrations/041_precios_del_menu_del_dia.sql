-- Secos que valen distinto a los demás (tilapia, trucha…): lista visible y
-- editable en el Menú del día, [{ "nombre": "Tilapia", "precio": 30000 }].
-- Aplica al seco cuyo nombre lleve esa palabra.
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS precios_secos JSONB;

-- Precios de El Mirador, dados por el dueño: sopa 6.000 + seco 17.000 = 23.000;
-- frijoles 8.000 (con seco se suman); seco de tilapia o trucha 30.000.
UPDATE menu_items i SET precio = 23000, precio_solo_sopa = 6000, precio_solo_seco = 17000,
       precios_secos = '[{"nombre":"Tilapia","precio":30000},{"nombre":"Trucha","precio":30000}]'
  FROM negocios n
 WHERE n.id = i.negocio_id AND n.nombre = 'El Mirador' AND i.activo
   AND i.nombre ~* '^[[:space:]]*men[uú][[:space:]]+del[[:space:]]+d[ií]a';
-- Con una sola presentación, el precio que se cobra es el de ella.
UPDATE menu_presentaciones p SET precio = 23000
  FROM menu_items i JOIN negocios n ON n.id = i.negocio_id
 WHERE p.item_id = i.id AND p.activo AND n.nombre = 'El Mirador' AND i.activo
   AND i.nombre ~* '^[[:space:]]*men[uú][[:space:]]+del[[:space:]]+d[ií]a'
   AND (SELECT COUNT(*) FROM menu_presentaciones x WHERE x.item_id = i.id AND x.activo) = 1;
UPDATE menu_items i SET precio_solo_sopa = 8000
  FROM negocios n
 WHERE n.id = i.negocio_id AND n.nombre = 'El Mirador' AND i.activo AND i.fijo_dia AND i.nombre ~* 'frijol'
   AND COALESCE(i.fijo_dia_tipo, 'sopa') = 'sopa';
