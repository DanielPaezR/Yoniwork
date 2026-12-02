-- Fase 3: proveedores, insumos, conteos y pedidos.

-- Pedidos hechos sin señal no se duplican.
ALTER TABLE pedidos_proveedor ADD COLUMN client_uuid UUID UNIQUE;
ALTER TABLE pedidos_proveedor ADD COLUMN fecha_pago TIMESTAMPTZ;

-- Un pedido contra entrega lo puede pagar el encargado con la plata de la
-- caja: queda como gasto de caja ligado al pedido y, cuando Yoni recibe el
-- cierre, el movimiento de Finanzas sale ya ligado al pedido.
ALTER TABLE gastos_caja ADD COLUMN pedido_proveedor_id INT REFERENCES pedidos_proveedor(id);

CREATE INDEX conteo_detalle_insumo_idx ON conteo_detalle (insumo_id);
CREATE INDEX pedido_detalle_insumo_idx ON pedido_detalle (insumo_id);
CREATE INDEX pedidos_proveedor_negocio_idx ON pedidos_proveedor (negocio_id, estado);
CREATE INDEX conteos_negocio_fecha_idx ON conteos_inventario (negocio_id, fecha DESC);
