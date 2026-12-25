-- Las bebidas se preguntan al enviar el pedido y van con los platos; las que
-- se anoten después son adicionales y se cobran. Quedan en el plato con el que
-- se anotaron: opciones.adicionales = { "Guandolo": { "n": 2, "gratis": 0 } }.
-- Cuentas abiertas que ya tenían "Jugo extra" cobrado: se conserva.
UPDATE cuenta_items i SET opciones = i.opciones || jsonb_build_object('adicionales', jsonb_build_object('Jugo extra', jsonb_build_object('n', x.cantidad, 'gratis', 0)))
FROM (
  SELECT DISTINCT ON (e.cuenta_id) p.id, e.cantidad
  FROM cuenta_items e JOIN cuentas_mesa c ON c.id = e.cuenta_id AND c.estado = 'abierta'
  JOIN cuenta_items p ON p.cuenta_id = e.cuenta_id AND p.estado NOT IN ('anulado', 'por_confirmar') AND p.opciones->>'bebida' IS NOT NULL
  WHERE e.menu_item_id IS NULL AND e.nombre = 'Jugo extra' AND e.estado <> 'anulado'
  ORDER BY e.cuenta_id, p.id DESC
) x WHERE i.id = x.id;
