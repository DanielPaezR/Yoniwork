# Contenido del tutorial. Cada paso: (captura, capítulo, quién, título, intro, pines)
# Un pin es (índice en pines.json | [x%, y%, ancho%, alto%], título, texto).
CAPITULOS = {
  'inicio': ('Empecemos', '#2b7cba'),
  'yoni': ('Tu tablero', '#2b7cba'),
  'caja': ('La caja del día', '#e0782f'),
  'qr': ('Menú QR y pedidos', '#8b4fe0'),
  'noche': ('Eventos y reservas', '#8b4fe0'),
  'inventario': ('Proveedores e inventario', '#e0782f'),
  'personal': ('Personal', '#1d9a60'),
  'config': ('Configuración', '#b08600'),
}

PASOS = [
 ('login', 'inicio', 'Todos', 'Así se entra',
  'Cada uno entra con su usuario: tú ves los dos negocios; Sebastián solo El Mirador y Laura solo La Estación. Y sí, ya está el puesto guardado para la pizzería.',
  [(0, 'Tu usuario', 'Tú entras como admin. A Sebastián y a Laura les creas el acceso desde Más → Usuarios.'),
   (1, 'Queda abierta', 'La sesión dura 30 días: no hay que estar escribiendo la clave cada vez.'),
   (2, 'Instala la app', 'Toca "Cómo" y te explica los pasos para dejarla en el celular como una app más. A todos les aparece esta sugerencia.')]),

 ('inicio', 'yoni', 'Yoni', 'Inicio: todo de un vistazo',
  'Es lo primero que ves al abrir la app. Arriba la plata, después lo que necesita tu atención y luego cómo va cada negocio.',
  [(0, 'Plata disponible', 'La suma de todas tus cuentas: Efectivo, Nequi, Bancolombia y Bold, cada una con su saldo.'),
   (1, 'La campana', 'El número rojo dice cuántas cosas están pendientes. Tócala para ver el detalle.'),
   (2, 'Cuentas por recibir', 'Cuando un encargado cierra caja te aparece aquí: cuánto te entrega y si faltó o sobró plata. En el ejemplo, Sebastián entrega $314.000 y faltaron $3.000.'),
   (3, 'Pendiente', 'Lo urgente en rojo (una mesa llamando, un pago vencido) y lo de hoy en amarillo.'),
   (4, 'Ingreso o gasto en 3 toques', 'Para anotar rápido cualquier plata que entra o sale.')]),

 ('inicio-negocio', 'yoni', 'Yoni', 'Cómo va cada negocio',
  'Cada negocio tiene su tarjeta con el color de su marca. Aquí ves El Mirador con datos de ejemplo.',
  [(0, 'Estado de la caja', 'Abierta, cerró y falta recibirla, recibida o sin abrir. Si quedó abierta desde ayer, se pone en rojo.'),
   (1, 'Vendido hoy', 'Y comparado con el mismo día de la semana pasada: hoy martes contra el martes pasado.'),
   (2, 'La semana', 'Lo que va de semana contra la semana pasada hasta el mismo día. Comparación justa, sin trampa.'),
   (3, 'Los últimos 14 días', 'Azul oscuro esta semana, azul claro la pasada. Toca cualquier barra y te dice cuánto se vendió ese día.'),
   (4, 'Último cierre', 'Si cuadró, si sobró o si faltó plata, y si ya lo recibiste.')]),

 ('inicio-platos', 'yoni', 'Yoni', 'Lo que más se vende',
  'Bajando en Inicio aparecen los platos estrella y la tarjeta de La Estación con su noche.',
  [(0, 'Top de la semana', 'Los 5 que más salen. La flecha verde ▲ dice que se vendió más que la semana pasada; la roja ▼, menos.'),
   (1, 'La Estación', 'Caja abierta desde las 9:08 p. m., con lo vendido y lo que está abierto en mesas.'),
   (2, 'La noche', 'El evento del día con su cover y cuántas reservas hay. La noche cuenta para el día en que abrió, aunque pase de medianoche.')]),

 ('avisos', 'yoni', 'Todos', 'Avisos y notificaciones',
  'La campana te trae aquí: todo lo que necesita atención, de los dos negocios, en una sola lista.',
  [(0, 'Rojo = urgente', 'Mesas llamando, cajas olvidadas, pagos vencidos o un faltante en un cierre.'),
   (1, 'Amarillo = hoy', 'Pedidos por QR sin confirmar, pagos que vencen hoy, reservas sin confirmar.'),
   (2, 'Azul = para tener en cuenta', 'Por ejemplo, a qué proveedores toca pedirles.'),
   (3, 'Notificaciones al celular', 'Tocas Activar y te llegan aunque la app esté cerrada: cada cierre de caja y un resumen a las 8 a. m. En iPhone primero hay que instalar la app (mira el paso 2).')]),

 ('movimiento', 'yoni', 'Yoni', 'Anotar un ingreso o un gasto',
  'Monto, de qué cuenta sale y de qué negocio es. Así de simple.',
  [(0, 'Tipo', 'Ingreso, gasto o traslado (por ejemplo, pasar plata de Nequi a Bancolombia).'),
   (1, 'Monto', 'Con botones rápidos de +10 mil, +50 mil, +100 mil...'),
   (2, 'Cuenta', 'Efectivo, Nequi, Bancolombia o Bold.'),
   (3, 'Negocio y categoría', 'Para saber después en qué se va la plata de cada negocio. "General" es lo que no es de ninguno.')]),

 ('finanzas', 'yoni', 'Yoni', 'Finanzas',
  'Tus cuentas, lo que entró y salió y en qué se va la plata. Los cierres de caja, pagos a proveedores y nómina llegan aquí solos.',
  [(0, 'Saldos', 'Cada cuenta con su saldo. Desliza para ver todas.'),
   (1, 'Periodo', 'Hoy, semana, mes o mes pasado.'),
   (2, 'Por negocio', 'Filtra para ver solo El Mirador, solo La Estación o lo general.'),
   (3, 'Entró, salió y quedó', 'El resultado del periodo, sin hacer cuentas a mano.'),
   (4, 'Por negocio y por categoría', 'Cuánto deja cada negocio y en qué se va la plata, con datos curiosos como "el 80% de los gastos fue en nómina".')]),

 ('caja', 'caja', 'Encargado', 'La caja del día (lo que ve Laura)',
  'El encargado entra directo aquí. Abre la caja con la base (en La Estación, $300 mil) y empieza a vender por mesa.',
  [(0, 'Cómo va la noche', 'Lo vendido, lo abierto en mesas y el efectivo que debería haber en la caja.'),
   (1, 'Pedidos por QR', 'Aviso de pedidos de los clientes esperando confirmación.'),
   (2, 'Evento de hoy', 'Si hay evento con cover, aparece aquí.'),
   (3, 'Las mesas', 'Cada zona con su consumo mínimo. Una mesa azul tiene cuenta abierta y muestra cuánto lleva. El sello "QR" dice que pidieron desde el celular.'),
   (4, 'Venta en barra', 'Para lo que no es de una mesa: barra, para llevar...'),
   (5, 'Cover', 'Cobra los covers de la puerta en 2 toques.')]),

 ('cuenta', 'caja', 'Encargado', 'La cuenta de una mesa',
  'Se toca la mesa y se van agregando los platos. Se busca rápido por nombre o por categoría.',
  [(0, 'Cantidades', 'Más o menos con los botones. En el ejemplo: 2 mojitos, uno sin azúcar.'),
   (1, 'Buscador', 'Escribe "mojito" y listo.'),
   (2, 'Toca para agregar', 'El número amarillo dice cuántos de ese plato lleva la mesa.'),
   (3, 'Cobrar', 'Cuando piden la cuenta.')]),

 ('cobrar', 'caja', 'Encargado', 'Cobrar (y dividir la cuenta)',
  'Una mesa puede pagar una parte en efectivo, otra por transferencia y otra con tarjeta.',
  [(0, 'Total a pagar', 'Si la mesa tenía reserva con anticipo, aquí ya sale descontado.'),
   (1, 'Efectivo', 'Si escribes con cuánto pagan, la app te dice cuánto dar de vuelta.'),
   (2, 'Transferencia', 'Se marca si llegó a Nequi o a Bancolombia. La tarjeta va a Bold.'),
   (3, 'Descuento', 'Por si hay cortesía o promoción. Queda registrado.')]),

 ('caja-abajo', 'caja', 'Encargado', 'Gastos de la caja y el cierre',
  'Si pagan algo con la plata de la caja (hielo, un domicilio, un proveedor), se anota aquí para que el cuadre dé.',
  [(0, 'Gasto de caja', 'Sale de la caja y te llega a Finanzas cuando recibes el cierre.'),
   (1, 'Lo que más ha salido hoy', 'Para saber qué se está moviendo en la noche.'),
   (2, 'Cerrar caja', 'Al final del día o de la noche.')]),

 ('cerrar', 'caja', 'Encargado', 'Cerrar caja',
  'La app calcula cuánto efectivo debería haber; el encargado cuenta y escribe cuánto hay de verdad.',
  [(0, 'No se cierra con cuentas abiertas', 'Si quedan mesas sin cobrar, la app avisa antes de cerrar.'),
   (1, 'Cuánto efectivo hay', 'Lo que contó. La base se queda en el negocio y lo demás es lo que te entrega.'),
   (2, 'Notas para Yoni', 'Por si quieren explicar algo, como un faltante.')]),

 ('caja-yoni', 'caja', 'Yoni', 'Tú recibes la caja',
  'Apenas cierran te llega una notificación. En Caja, o en Inicio, ves lo que te van a entregar.',
  [(0, 'Cambias de negocio', 'Tú ves la caja de cualquiera de los dos.'),
   (1, 'Por recibir', 'Toca el cierre para ver el detalle.')]),

 ('recibir', 'caja', 'Yoni', 'El detalle del cierre',
  'Todo lo que pasó en el día, sin tener que preguntar.',
  [([50, 39, 92, 12], 'Debería haber vs. contaron', 'Base + ventas en efectivo − gastos = lo que debería haber. En el ejemplo faltaron $3.000.'),
   ([50, 70, 92, 17], 'A qué cuenta entra cada cosa', 'Efectivo para ti, transferencias a Nequi o Bancolombia, tarjetas a Bold.'),
   (2, 'La nota del encargado', '"Faltaron 3 mil, creo que fue un vuelto".'),
   (3, 'Recibí', 'Al tocarlo, las ventas, los gastos y el faltante se anotan solos en Finanzas.')]),

 ('sin-senal-arriba', 'caja', 'Todos', 'Funciona sin señal',
  'Si se cae el internet en plena noche, se sigue trabajando normal. Todo queda guardado en el celular.',
  [(0, '"1 por enviar"', 'Lo que se anotó sin señal se envía solo cuando vuelve el internet, sin duplicar nada. Aquí, un gasto de hielo y limones.')]),

 ('carta', 'qr', 'Cliente', 'Lo que ve el cliente al escanear el QR',
  'Cada mesa tiene su código. El cliente lo escanea con la cámara y ve la carta, sin instalar nada.',
  [(0, 'Evento de hoy', 'Noche de salsa, cover $20.000.'),
   (1, 'Su cuenta en vivo', 'Lo que lleva la mesa y cómo va cada cosa: por confirmar, preparando, listo, entregado.'),
   (2, 'Categorías', 'Botellas, cócteles, cervezas, picadas...'),
   (3, 'Pedir', 'Si el negocio tiene activados los pedidos por QR, agrega con el +. Si no, solo ve la carta con los precios.')]),

 ('carrito', 'qr', 'Cliente', 'El cliente envía su pedido',
  'Puede escribir notas y al enviar el pedido le llega al encargado.',
  [(0, 'Notas', '"Con poquito hielo".'),
   (1, 'Enviar', 'El pedido NO se cobra hasta que un mesero lo confirma. Así nadie hace pedidos de chiste.')]),

 ('pedidos', 'qr', 'Encargado', 'Pedidos: llega el pedido',
  'A Laura le suena el celular y le aparece un número en el menú. Aquí ve todo.',
  [(0, 'Mesas llamando', 'El cliente puede llamar al mesero o pedir la cuenta desde el QR. Se marca "Atendido" cuando se va.'),
   (1, 'Nuevo por QR', 'Qué pidió cada mesa, con sus notas.'),
   (2, 'Confirmar', 'Con un toque se carga a la cuenta y pasa a preparar.'),
   (3, 'Rechazar', 'Si es un error o no hay. También se puede quitar una sola cosa con la ×.')]),

 ('preparar', 'qr', 'Encargado', 'Barra y cocina',
  'Lo confirmado aparece para preparar, separado por barra y cocina según la categoría del menú.',
  [(0, 'Todo, barra o cocina', 'El bartender ve solo lo suyo; la cocina, lo suyo.'),
   (1, 'Listo → Entregado', 'Se marca cuando está listo y cuando se entrega. El cliente lo ve en su celular.'),
   (2, 'Todo entregado', 'Para limpiar el tablero de un solo toque.')]),

 ('qr', 'qr', 'Yoni', 'Imprimir los códigos QR',
  'En Más → Menú y mesas → Códigos QR. Cada mesa tiene el suyo; se imprimen todos de una vez.',
  [(0, 'Pedidos por QR', 'Activado: el cliente pide desde la mesa. Apagado: solo ve la carta. En La Estación está activado; en El Mirador, apagado por ahora.'),
   (1, 'Un código por mesa', 'Así la app sabe de qué mesa viene el pedido.'),
   (2, 'Imprimir todos', 'Salen listos para recortar y pegar en las mesas.')]),

 ('reservas', 'noche', 'Todos', 'Eventos y reservas',
  'El calendario de La Estación: qué evento hay cada noche y quién reservó qué mesa.',
  [(0, 'Los próximos días', 'El puntico dice qué días tienen reservas o evento.'),
   (1, 'El evento', 'Nombre, hora y cover. Muestra cuántos covers se han vendido.'),
   (2, 'Mapa de mesas', 'Las reservadas salen en verde con el nombre de quien reservó. No se puede reservar dos veces la misma mesa.'),
   (3, 'Resumen', 'Reservas, personas, mínimos y anticipos de la noche.'),
   (4, 'Nueva reserva', 'Con el botón +.')]),

 ('reserva', 'noche', 'Todos', 'Una reserva',
  'Nombre, celular, personas, hora, mesa y consumo mínimo. El anticipo se registra aquí mismo.',
  [(0, 'Estado', 'Pendiente, confirmada, no llegó o cancelada. Al registrar el anticipo queda confirmada.'),
   ([50, 29.7, 92, 6.5], 'Llegó', 'Un toque abre la cuenta de su mesa, con su consumo mínimo y su anticipo ya cargados.'),
   ([62, 77.5, 21, 5.5], 'Mesa', 'Al elegir la mesa se pone solo el consumo mínimo de su zona (VIP $400 mil, Pista $150 mil).'),
   (3, 'Consumo mínimo', 'Si no lo alcanzan, con "Cobrar el mínimo" se agrega la diferencia. Más abajo: el anticipo y la confirmación por WhatsApp.')]),

 ('proveedores', 'inventario', 'Todos', 'Proveedores',
  'Cada proveedor con su ciclo: cada cuántos días se le pide, si es contra entrega o a crédito.',
  [(0, 'Tres pestañas', 'Proveedores, inventario (los insumos) y pedidos.'),
   (1, 'Toca pedir', 'La app avisa cuando ya toca hacerle el pedido o cuando algo se está acabando.'),
   (2, 'Hacer pedido', 'Te arma el pedido sugerido.'),
   (3, 'Crédito', 'Si es a crédito, la app calcula la fecha de pago y te avisa cuando vence.')]),

 ('sugerencia', 'inventario', 'Todos', 'El pedido sugerido',
  'La app calcula cuánto pedir para que alcance hasta el próximo pedido, según lo que se gastó entre los conteos.',
  [(0, 'Cantidad', 'Ya viene sugerida en la unidad de compra (caja, paca, bulto). Se puede ajustar.'),
   (1, 'Cuánto alcanza', 'Con lo que hay, para cuántos días da.'),
   (2, 'El último pedido', 'Cuánto se pidió la última vez y cuándo.'),
   (3, 'WhatsApp', 'Envía el pedido listo al WhatsApp del proveedor.')]),

 ('insumos', 'inventario', 'Todos', 'Inventario',
  'Los insumos de cada proveedor, cuánto se gasta por semana y para cuántos días alcanza.',
  [(0, 'Contar', 'Cada 8 días se cuenta lo que hay. Con eso la app calcula el consumo.'),
   (1, 'Por proveedor', 'Cada insumo dice cuánto se gasta a la semana y cuánto le queda.')]),

 ('conteo', 'inventario', 'Todos', 'El conteo',
  'Se cuenta lo que hay. Lo que esté en empaque cerrado se anota en empaques y lo suelto en unidades.',
  [(0, 'Buscar', 'Para encontrar rápido el insumo.'),
   (1, 'Empaques y sueltos', 'Ejemplo: 2 cajas y 5 sueltas. La app hace la cuenta.')]),

 ('pedidos-prov', 'inventario', 'Todos', 'Pedidos a proveedores',
  'Cada pedido pasa por pedido → recibido → pagado.',
  [(0, 'Estado y pago', 'Al recibir se confirma lo que llegó y su precio. Se paga desde una cuenta o con la plata de la caja, y queda en Finanzas.')]),

 ('cronograma', 'personal', 'Todos', 'Cronograma del personal',
  'La semana de cada negocio. Quien tiene horario fijo se llena solo; lo demás se arrastra con el dedo.',
  [(0, 'Negocio', 'El Mirador o La Estación.'),
   (1, 'Arrastrar', 'Mantén presionado un nombre y suéltalo en un día: queda el turno. También se mueve un turno de un día a otro arrastrándolo.'),
   ([29.6, 54, 25, 4.5], 'Un turno', 'Tócalo para cambiar la hora o agregar una nota.'),
   (3, 'Otras semanas', 'Con las flechas pasas de semana. Los horarios fijos se llenan solos hasta 8 semanas adelante.')]),

 ('cronograma-mes', 'personal', 'Todos', 'Vista del mes',
  'Todo el mes de un vistazo, con las iniciales de quién trabaja cada día.',
  []),

 ('pagos', 'personal', 'Yoni', 'Pagos del personal',
  'Quincena el 15 y el último día del mes, semanal el domingo, mensual el último día, o por turno.',
  [(2, 'Por pagar ya', 'Lo vencido y lo de hoy.'),
   (0, 'Vencido', 'Ana tenía que recibir su quincena ayer.'),
   (1, 'Pagar', 'Eliges la cuenta (o la caja) y se anota solo en Finanzas como nómina. Si alguien entró a mitad de quincena, se calcula lo proporcional.')]),

 ('equipo', 'personal', 'Yoni', 'El equipo',
  'Cada persona con su cargo, forma de pago, valor y horario fijo. El encargado no ve los sueldos.',
  []),

 ('menu', 'config', 'Yoni', 'Menú y mesas',
  'Aquí armas la carta de cada negocio: categorías, platos, precios y si están agotados.',
  [(0, 'Menú o mesas', 'Dos pestañas: la carta y las mesas con sus zonas.'),
   (1, 'Códigos QR', 'Atajo para imprimir los QR.'),
   (2, 'Un plato', 'Tócalo para cambiar precio, descripción o foto, o marcarlo agotado. La cámara gris dice que todavía no tiene foto. Si está agotado, el cliente lo ve pero no lo puede pedir.'),
   (3, 'Agregar', 'Cada categoría tiene su botón. La categoría dice si el plato va a barra o a cocina.')]),

 ('mesas', 'config', 'Yoni', 'Zonas y mesas',
  'Creas zonas (VIP, Pista, Terraza...) con su consumo mínimo, y las mesas de una vez: "de la 1 a la 12".',
  []),

 ('mas', 'config', 'Todos', 'Más',
  'Todo lo demás está aquí.',
  [(0, 'Menú y mesas', 'Solo tú.'),
   (1, 'Avisos y notificaciones', 'Lo pendiente y el botón para activarlas en el celular.'),
   (2, 'Usuarios', 'Los accesos de Sebastián y Laura (y de la persona que encargue la pizzería).')]),

 # ---- pasos nuevos ----
 ('instalar', 'inicio', 'Todos', 'Instálala como app',
  'Así queda con su ícono en el celular, abre más rápido, funciona sin señal y llegan las notificaciones. En Android el botón dice "Instalar" y lo hace solo; en iPhone son 4 toques:',
  [(0, 'Compartir', 'El cuadrito con la flecha hacia arriba, en la barra de Safari. En los iPhone más nuevos está dentro de los tres puntos ⋯.'),
   (1, 'Agregar a inicio', 'Bajas un poco en la lista y lo tocas.'),
   (2, 'Agregar', 'Arriba a la derecha. Ya queda el ícono de YoniWork en la pantalla.'),
   (3, 'Entrar otra vez', 'Ábrela desde el ícono y entra con tu usuario. El iPhone la trata como una app aparte, por eso pide la clave una vez más.')]),

 ('menu-foto', 'config', 'Yoni', 'Fotos de los platos',
  'Al tocar un plato le pones foto: se toma con la cámara o se elige de la galería, y la app la achica sola para que cargue rápido en el celular del cliente. (En el ejemplo son dibujos; con fotos reales se ve todavía mejor.)',
  [(0, 'La foto', 'Así la ve el cliente en el menú QR. Si el plato no tiene, sale un cuadro que dice "Agregar foto".'),
   (1, 'Cambiar', 'Toma otra o elige una de la galería.'),
   (2, 'Quitar', 'Se quita al guardar.'),
   (3, 'Descripción', 'Sale debajo del nombre en la carta. Vende más "con chicharrón, huevo y aguacate" que solo el nombre.')]),

 ('carta-foto', 'qr', 'Cliente', 'La foto en grande',
  'Si el plato tiene foto, el cliente la toca y la ve en grande, con lo que trae y el botón para pedirlo.',
  [(0, 'La foto', 'Los platos con foto se piden más.'),
   (1, 'Precio', 'Si está agotado, dice "Agotado" y no se puede pedir.'),
   (2, 'Agregar al pedido', 'Lo suma al pedido sin tener que buscarlo otra vez.')]),

 ('carta-abajo', 'qr', 'Cliente', 'Llamar al mesero o pedir la cuenta',
  'Al final de la carta el cliente tiene dos botones. Al tocarlos, al encargado le suena el celular.',
  [(0, 'Fotos al lado', 'Cada plato con foto la muestra en pequeño; tocándola se ve grande.'),
   (1, 'Llamar al mesero', 'Al encargado le aparece en rojo: "mesa llamando".'),
   (2, 'Pedir la cuenta', 'Igual, pero avisa que quieren pagar.')]),

 ('l-avisos', 'caja', 'Encargado', 'Avisos y notificaciones',
  'Esta lista te dice qué necesita atención en tu negocio. También te recuerda cuándo toca pedirle a cada proveedor.',
  [(0, 'Rojo = urgente', 'Una mesa llamando al mesero o pidiendo la cuenta.'),
   (1, 'Amarillo = ahora', 'Pedidos por QR esperando que los confirmes.'),
   (2, 'Notificaciones al celular', 'Toca Activar y te suena el celular cuando una mesa pide o llama, aunque esté bloqueado. En iPhone, primero instala la app.')]),

 ('l-cronograma', 'personal', 'Encargado', 'Los turnos del equipo',
  'La semana de tu negocio. Quien tiene horario fijo se llena solo; lo demás se arrastra con el dedo.',
  [(0, 'Cronograma o pagos', 'Los turnos de la semana y, al lado, los pagos por turno.'),
   (1, 'Arrastrar', 'Mantén presionado un nombre y suéltalo en un día: queda el turno. Un turno también se pasa de un día a otro arrastrándolo.'),
   (2, 'Otras semanas', 'Con las flechas. Arriba eliges ver la semana o el mes completo.')]),

 ('l-pagos', 'personal', 'Encargado', 'Pagos por turno',
  'Aquí ves a quiénes se les paga por turno (bartenders, meseros de la noche). Lo pagas con la plata de la caja y queda anotado para el cierre.',
  [(0, 'Por pagar ya', 'Lo que se debe hoy. En el ejemplo, todos están al día.'),
   (1, 'Cada persona', 'Su cargo y cuánto se le paga por turno. Los sueldos fijos solo los ve Yoni.')]),

 ('l-mas', 'config', 'Encargado', 'Más',
  'Lo demás está aquí.',
  [(0, 'Personal', 'Turnos de la semana y pagos por turno.'),
   (1, 'Avisos y notificaciones', 'Lo pendiente y el botón para activarlas.'),
   (2, 'Proveedores e inventario', 'Conteos, pedidos y el pedido sugerido.'),
   (3, 'Cerrar sesión', 'Si prestas el celular o alguien más va a usarlo.')]),

 ('usuarios', 'config', 'Yoni', 'Usuarios',
  'Le creas el acceso a cada encargado y lo amarras a su negocio. Solo ve lo de su negocio.',
  []),
]

QUIZ = [
  ('Un cliente pide 2 mojitos desde el QR. ¿Cuándo se suman a la cuenta?',
   ['De una, apenas los pide', 'Cuando el encargado los confirma en Pedidos', 'Al final, cuando pide la cuenta'], 1,
   'Así se evitan pedidos falsos o de chiste.'),
  ('Se cae el internet a la 1 a. m. en La Estación. ¿Qué pasa?',
   ['Se pierde lo que se anote', 'Toca anotar en papel', 'Se sigue normal: todo queda en el celular y se envía solo al volver la señal'], 2,
   'Arriba sale "1 por enviar" mientras tanto.'),
  ('Una reserva dejó $150.000 de anticipo y consumió $400.000. ¿Cuánto se cobra?',
   ['$400.000', '$250.000', '$550.000'], 1,
   'El anticipo ya entró a Finanzas, así que al cobrar se descuenta solo.'),
  ('En "Lo que más sale" la Limonada de coco tiene ▲ verde. ¿Qué significa?',
   ['Que se vendió más que la semana pasada hasta el mismo día', 'Que se está acabando', 'Que subió de precio'], 0,
   'La flecha roja ▼ es lo contrario.'),
  ('¿Dónde ves si a Sebastián le faltó plata en el cierre?',
   ['En Personal', 'En Inicio, en "Cuentas por recibir" (y te llega una notificación)', 'Hay que preguntarle'], 1,
   'Además el faltante se anota solo en Finanzas al recibir.'),
]

CHECKLIST = [
  'Instalar YoniWork en el celular (al entrar, la app te muestra cómo)',
  'Activar las notificaciones (Más → Avisos y notificaciones)',
  'Revisar el menú de cada negocio con sus precios',
  'Ponerles foto a los platos y tragos estrella',
  'Crear las zonas y mesas (con el consumo mínimo de cada zona)',
  'Imprimir los códigos QR y pegarlos en las mesas',
  'Cargar proveedores e insumos y hacer el primer conteo',
  'Cargar al equipo con su horario fijo y forma de pago',
  'Crear los usuarios de Sebastián y Laura',
  'Definir la base de caja de cada negocio',
]


# ============ ROLES ============
# Cada rol tiene su propio recorrido (orden de pantallas), textos donde haga
# falta, mapa, prueba y lista para arrancar.
ORDEN_YONI = ['login', 'instalar', 'inicio', 'inicio-negocio', 'inicio-platos', 'avisos', 'movimiento', 'finanzas',
  'caja', 'cuenta', 'cobrar', 'caja-abajo', 'cerrar', 'caja-yoni', 'recibir', 'sin-senal-arriba',
  'carta', 'carta-foto', 'carrito', 'carta-abajo', 'pedidos', 'preparar', 'qr', 'reservas', 'reserva',
  'proveedores', 'sugerencia', 'insumos', 'conteo', 'pedidos-prov', 'cronograma', 'cronograma-mes', 'pagos', 'equipo',
  'menu', 'menu-foto', 'mesas', 'mas', 'usuarios']
ORDEN_ENC = ['login', 'instalar', 'caja', 'cuenta', 'cobrar', 'caja-abajo', 'cerrar', 'sin-senal-arriba', 'l-avisos',
  'carta', 'carrito', 'pedidos', 'preparar', 'reservas', 'reserva',
  'proveedores', 'sugerencia', 'insumos', 'conteo', 'pedidos-prov', 'l-cronograma', 'l-pagos', 'l-mas']
ORDEN_CLI = ['carta', 'carta-foto', 'carrito', 'carta-abajo']

# Textos que cambian según quién lee. pines: {posición: (título, texto)}
TEXTOS = {
 'enc': {
  'login': {'intro': 'Entras con el usuario y la clave que te da Yoni. Solo ves tu negocio: Sebastián, El Mirador; Laura, La Estación.',
            'pines': {0: ('Tu usuario', 'Te lo crea Yoni. Si se te olvida la clave, él te la cambia.')}},
  'caja': {'titulo': 'Tu caja del día', 'intro': 'Entras directo aquí. Abres la caja con la base (en La Estación, $300 mil) y empiezas a vender por mesa.'},
  'caja-abajo': {'pines': {0: ('Gasto de caja', 'Sale de la caja. Así el cuadre da y Yoni sabe en qué se fue la plata.')}},
  'cerrar': {'intro': 'La app calcula cuánto efectivo debería haber; tú cuentas y escribes cuánto hay de verdad.',
             'pines': {1: ('Cuánto efectivo hay', 'Lo que contaste. La base se queda en el negocio y lo demás se lo entregas a Yoni. A él le llega una notificación al instante.')}},
  'carrito': {'intro': 'Puede escribir notas y, al enviar el pedido, te llega a ti.'},
  'pedidos': {'intro': 'Te suena el celular y aparece un número en Pedidos. Aquí ves todo.'},
  'pedidos-prov': {'pines': {0: ('Estado y pago', 'Al recibir se confirma lo que llegó y su precio. Si se paga con la plata de la caja, queda anotado para el cierre.')}},
  'proveedores': {'pines': {3: ('Crédito', 'Si es a crédito, la app calcula la fecha de pago y le avisa a Yoni cuando vence.')}},
 },
 'cli': {
  'carta': {'titulo': 'Escanea el QR de tu mesa', 'intro': 'Abre la cámara del celular, apunta al código de la mesa y toca el enlace. No hay que instalar nada ni crear cuenta.',
            'pines': {0: ('Lo de hoy', 'El evento de la noche y su cover.'),
                      1: ('Tu cuenta en vivo', 'Lo que lleva tu mesa y cómo va cada cosa: por confirmar, preparando, listo, entregado.'),
                      3: ('Pedir', 'Toca + para agregar. (En algunos lugares la carta es solo para ver los precios.)')}},
  'carta-foto': {'intro': 'Toca la foto de un plato para verla en grande, con lo que trae.',
                 'pines': {2: ('Agregar al pedido', 'Lo suma a tu pedido.')}},
  'carrito': {'titulo': 'Envía tu pedido', 'intro': 'Revisa lo que elegiste, agrega notas y envíalo.',
              'pines': {0: ('Notas', '"Con poquito hielo", "sin cebolla"...'),
                        1: ('Enviar', 'Un mesero lo confirma y empiezan a prepararlo. Pagas al final.')}},
  'carta-abajo': {'titulo': 'Llama al mesero o pide la cuenta', 'intro': 'Al final de la carta tienes dos botones; al mesero le llega el aviso al instante.',
                  'pines': {1: ('Llamar al mesero', 'Si necesitas algo.'),
                            2: ('Pedir la cuenta', 'Cuando quieran pagar. Se puede dividir entre efectivo, transferencia y tarjeta.')}},
 },
}

QUIEN = {
 'yoni': {'Yoni': '👤 Lo ves tú', 'Encargado': '🧑‍🍳 Lo usa el encargado', 'Cliente': '🙋 Lo ve el cliente', 'Todos': '👥 Tú y los encargados'},
 'enc': {'Yoni': '👤 Lo ve Yoni', 'Encargado': '🧑‍🍳 Lo haces tú', 'Cliente': '🙋 Lo ve el cliente', 'Todos': '👥 Tú y Yoni'},
 'cli': {'Yoni': '👤 El dueño', 'Encargado': '🧑‍🍳 El mesero', 'Cliente': '🙋 Lo ves tú', 'Todos': '👥 Todos'},
}

META = {
 'yoni': {'nombre': 'Yoni', 'etiqueta': 'El dueño', 'emoji': '👑', 'tiempo': '8 minutos',
   'saludo': 'Hola, Yoni 👋<br>Este es <span>tu YoniWork</span>',
   'bajada': 'Una app en tu celular para manejar El Mirador y La Estación (y pronto la pizzería) sin cuadernos, sin chats perdidos y sin sorpresas en la caja. Con «Siguiente» te voy mostrando cada parte de la pantalla, una por una.',
   'promesas': [('💵', 'La caja cuadra sola', 'Ves cuánto vendió cada negocio y si faltó un peso, sin preguntar.'),
                ('📱', 'Menú QR en cada mesa', 'Con fotos. El cliente pide desde su celular y le llega a la barra.'),
                ('🔔', 'Te avisa lo importante', 'Cierres de caja, pagos que vencen y un resumen cada mañana.'),
                ('📶', 'Funciona sin señal', 'Si se cae el internet, se sigue trabajando y luego se envía solo.')]},
 'enc': {'nombre': 'Encargado(a)', 'etiqueta': 'Sebastián · Laura', 'emoji': '🧑‍🍳', 'tiempo': '5 minutos',
   'saludo': 'Hola 👋<br>Así es <span>tu día con YoniWork</span>',
   'bajada': 'Desde tu celular abres la caja, llevas la cuenta de cada mesa, recibes los pedidos del QR y cierras sin hacer cuentas a mano. Con «Siguiente» te voy mostrando cada parte de la pantalla, una por una.',
   'promesas': [('🧾', 'Cuentas por mesa', 'Agregas, divides y cobras en segundos.'),
                ('📲', 'Pedidos del QR', 'Te suena el celular cuando una mesa pide o llama.'),
                ('💵', 'Cierre sin calculadora', 'La app te dice cuánto efectivo debe haber.'),
                ('📶', 'Funciona sin señal', 'Si se cae el internet, sigues trabajando normal.')]},
 'cli': {'nombre': 'Cliente', 'etiqueta': 'En la mesa', 'emoji': '🙋', 'tiempo': '1 minuto',
   'saludo': 'Hola 👋<br>Pide <span>desde tu mesa</span>',
   'bajada': 'Escanea el código de tu mesa con la cámara y listo: ves la carta con fotos, pides, sigues tu pedido y llamas al mesero sin levantar la mano.',
   'promesas': [('📷', 'Sin instalar nada', 'Solo la cámara del celular.'),
                ('🍹', 'Carta con fotos', 'Con precios y lo que trae cada plato.'),
                ('⏱️', 'Sigue tu pedido', 'Por confirmar, preparando, listo, entregado.'),
                ('🔔', 'Llama al mesero', 'O pide la cuenta con un toque.')]},
}

# Mapa mental de cada rol: (título, subtítulo, emoji, color, suave, [(hoja, pantalla)], pronto)
RAMAS = {
 'yoni': [
  ('Tú (Yoni)', 'Ves todo', '👑', '#2b7cba', '#e3f2fc', [('Inicio y gráficas', 'inicio'), ('Avisos y notificaciones', 'avisos'), ('Finanzas y cuentas', 'finanzas'), ('Recibir las cajas', 'caja-yoni'), ('Pagos del personal', 'pagos')]),
  ('El Mirador', 'Sebastián', '🍽️', '#e0782f', '#fdeedf', [('Caja del día', 'caja'), ('Cuentas por mesa', 'cuenta'), ('Cobrar y dividir', 'cobrar'), ('Cerrar caja', 'cerrar'), ('Proveedores', 'proveedores'), ('Pedido sugerido', 'sugerencia')]),
  ('La Estación', 'Laura', '🪩', '#8b4fe0', '#efe6fc', [('Carta QR con fotos', 'carta'), ('Pedidos que llegan', 'pedidos'), ('Barra y cocina', 'preparar'), ('Eventos y cover', 'reservas'), ('Reservas y anticipos', 'reserva')]),
  ('Para todos', 'Los dos negocios', '🤝', '#1d9a60', '#e1f4ea', [('Instalar la app', 'instalar'), ('Turnos (arrastrar)', 'cronograma'), ('Inventario y conteo', 'insumos'), ('Funciona sin señal', 'sin-senal-arriba')]),
  ('Configuración', 'Lo armas tú', '⚙️', '#b08600', '#fff4cf', [('Menú y precios', 'menu'), ('Fotos de los platos', 'menu-foto'), ('Zonas y mesas', 'mesas'), ('Códigos QR', 'qr'), ('Usuarios', 'usuarios')]),
  ('Pizzería', 'Muy pronto', '🍕', '#8a9bab', '#f0f3f6', [('Igual a los otros', None), ('Caja, QR y encargada', None)], True),
 ],
 'enc': [
  ('Tu caja', 'Todos los días', '🧾', '#e0782f', '#fdeedf', [('Abrir y vender', 'caja'), ('Cuenta por mesa', 'cuenta'), ('Cobrar y dividir', 'cobrar'), ('Gastos de caja', 'caja-abajo'), ('Cerrar caja', 'cerrar')]),
  ('Pedidos del QR', 'Lo que piden', '📲', '#8b4fe0', '#efe6fc', [('Lo que ve el cliente', 'carta'), ('Llega el pedido', 'pedidos'), ('Barra y cocina', 'preparar'), ('Avisos', 'l-avisos')]),
  ('La noche', 'Eventos', '🪩', '#c2477f', '#fbe5ef', [('Eventos y cover', 'reservas'), ('Reservas y anticipos', 'reserva')]),
  ('Proveedores', 'E inventario', '📦', '#1d9a60', '#e1f4ea', [('Proveedores', 'proveedores'), ('Pedido sugerido', 'sugerencia'), ('Inventario y conteo', 'insumos'), ('Pedidos', 'pedidos-prov')]),
  ('Personal', 'Tu equipo', '👥', '#b08600', '#fff4cf', [('Turnos', 'l-cronograma'), ('Pagos por turno', 'l-pagos')]),
  ('Tu celular', 'La app', '📱', '#2b7cba', '#e3f2fc', [('Instalar la app', 'instalar'), ('Sin señal', 'sin-senal-arriba'), ('Más', 'l-mas')]),
 ],
 'cli': [
  ('La carta', 'Escanea el QR', '🍹', '#8b4fe0', '#efe6fc', [('Escanear y ver', 'carta'), ('Fotos en grande', 'carta-foto')]),
  ('Pedir', 'Desde la mesa', '🛒', '#e0782f', '#fdeedf', [('Enviar el pedido', 'carrito'), ('Seguir tu pedido', 'carta')]),
  ('Ayuda', 'Sin levantar la mano', '🔔', '#1d9a60', '#e1f4ea', [('Llamar al mesero', 'carta-abajo'), ('Pedir la cuenta', 'carta-abajo')]),
 ],
}

QUIZ_ROL = {
 'yoni': QUIZ,
 'enc': [
  ('Un cliente pide 2 mojitos desde el QR. ¿Cuándo se suman a la cuenta?',
   ['De una, apenas los pide', 'Cuando tú los confirmas en Pedidos', 'Al final, cuando pide la cuenta'], 1,
   'Así se evitan pedidos falsos o de chiste.'),
  ('Se cae el internet a la 1 a. m. ¿Qué pasa?',
   ['Se pierde lo que se anote', 'Toca anotar en papel', 'Sigues normal: todo queda en el celular y se envía solo al volver la señal'], 2,
   'Arriba sale "1 por enviar" mientras tanto.'),
  ('Pagaron el hielo con plata de la caja. ¿Qué haces?',
   ['Nada, al final se cuadra', 'Lo anotas en "Gasto de caja"', 'Le escribes a Yoni'], 1,
   'Así el cierre cuadra y Yoni ve en qué se fue la plata.'),
  ('Una reserva dejó $150.000 de anticipo y consumió $400.000. ¿Cuánto cobras?',
   ['$400.000', '$250.000', '$550.000'], 1,
   'El anticipo ya se pagó, así que al cobrar se descuenta solo.'),
  ('Al cerrar la caja, ¿qué escribes?',
   ['Lo que vendiste', 'El efectivo que contaste de verdad', 'Lo que diga la app'], 1,
   'La app calcula lo que debería haber; si no cuadra, se ve el faltante o sobrante y puedes dejar una nota.'),
 ],
 'cli': [
  ('¿Hay que instalar algo para ver la carta?',
   ['Sí, una app', 'No: escaneas el QR con la cámara y listo', 'Hay que crear una cuenta'], 1,
   'Funciona en cualquier celular con cámara.'),
  ('Enviaste un pedido y dice "Por confirmar". ¿Qué significa?',
   ['Que ya está listo', 'Que un mesero lo confirma y luego lo preparan', 'Que se canceló'], 1,
   'Después pasa a "Preparando", "Listo" y "Entregado".'),
  ('¿Cómo pides la cuenta?',
   ['Levantando la mano', 'Con el botón "Pedir la cuenta" al final de la carta', 'No se puede'], 1,
   'Al mesero le llega el aviso al celular.'),
 ],
}

CHECKLIST_ROL = {
 'yoni': CHECKLIST,
 'enc': [
  'Instalar YoniWork en el celular (toca "Cómo" en la sugerencia al entrar)',
  'Entrar con el usuario que te dio Yoni',
  'Activar las notificaciones (Más → Avisos y notificaciones)',
  'Abrir la caja con la base del día',
  'Probar una cuenta de mesa: agregar, cobrar y dividir',
  'Hacer el primer conteo del inventario',
  'Revisar los turnos de la semana',
 ],
 'cli': [],
}
