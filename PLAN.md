# YoniWork: plan del proyecto

PWA para el celular con la que Yoni administra sus negocios (restaurante, discoteca y, pronto, la pizzería) desde un solo lugar: caja, mesas, menú, proveedores, inventario, empleados y finanzas.

## Decisiones de base

| Tema | Decisión | Por qué |
|---|---|---|
| Stack | React 18 + Vite (PWA) / Node + Express / PostgreSQL | Igual que *Manejo_inventarios*: se recicla código y el despliegue en Railway ya está probado |
| Despliegue | Railway, un solo servicio (el backend sirve el frontend compilado) + plugin de PostgreSQL | Mismo esquema de `railway.json` del otro repo |
| Base de datos | Migraciones `.sql` numeradas que se aplican solas al arrancar | Copiado de `helpers/migraciones.js` |
| Multinegocio | Tabla `negocios` (restaurante, discoteca, pizzería). Casi todo lleva `negocio_id` | La pizzería se agrega con un registro, sin tocar código |
| Dinero | Pesos colombianos y hora de Colombia (UTC-5) | |
| Sin conexión | Se **leen** los datos guardados en el celular (IndexedDB) y se **encolan** las escrituras con un id único para enviarlas al volver la señal; el servidor ignora los duplicados | La app nunca se queda en blanco ni pierde una comanda o un gasto |

> Sobre localStorage: se usa solo para la sesión y las preferencias. Los datos van en **IndexedDB**, que guarda mucho más (localStorage se queda corto con menú, mesas e historial) y no bloquea la pantalla.

## Roles

| Rol | Quién | Qué ve |
|---|---|---|
| `admin` | Yoni (y Daniel como soporte) | Todo, en todos los negocios |
| `encargado` | Sebastián (El Mirador), Laura (La Estación) | Caja de su negocio: abrir con base, mesas, cierre y entrega de cuentas, gastos de caja |
| `mesero` / `barra` | (no se usan por ahora: solo entran Yoni y los dos encargados) | |
| Público | Clientes | Menú por QR de la mesa |

## Módulos

### 1. Finanzas (primero, ya empezado)
- Ingreso, egreso o traslado en 3 toques: monto → cuenta (Efectivo, Nequi, Bancolombia) → negocio → categoría.
- Saldo de cada cuenta, totales del mes por negocio y por categoría, últimos movimientos.
- Los cierres de caja, pagos a proveedores y pagos de nómina generan su movimiento solos.

### 2. Caja diaria (restaurante y discoteca)
- **Apertura**: el encargado registra la base (discoteca: 300k–350k).
- Durante el día: ventas por mesa (efectivo, tarjeta o transferencia) y gastos pagados desde la caja.
- **Cierre**: el sistema calcula lo esperado (base + ventas en efectivo − gastos), el encargado cuenta el efectivo y queda la diferencia. Yoni recibe el resumen y confirma que recibió el dinero (pasa a la cuenta Efectivo).

### 3. Menú, mesas y comandas
- Menú con categorías, foto, precio y disponible / agotado.
- Mesas por negocio (en la discoteca, también por zona, como VIP o barra), cada una con su QR.
- Cuenta abierta por mesa: platos, notas y división del pago en varios métodos.
- Menú público por QR. En la discoteca el cliente pide desde el QR y el pedido llega a la barra o al mesero, que lo confirma (para evitar pedidos falsos).
- Vista de barra o cocina con los pedidos pendientes.

### 4. Proveedores, inventario y pedidos
- 11 proveedores aprox. por negocio, con su ciclo de pedido (cada 8 días o "cuando se acabe").
- **Insumos** con unidad de conteo (unidad, kg, litro…) y unidad de compra (caja, bulto, paca…) con su factor. Ejemplo: 1 caja = 24 unidades.
- **Conteo cada 8 días**: Yoni cuenta y el sistema calcula el consumo desde el conteo anterior más lo que llegó en ese tiempo.
- **Sugerencia de pedido** (adaptada de `/api/proveedores/:id/sugerencia-pedido` del otro repo). Como aquí no hay venta por producto, el consumo sale de los conteos:
  `consumo/día = (conteo anterior + recibido − conteo actual) / días`, con el mismo 60% reciente / 40% histórico y el ciclo del proveedor. Muestra la cantidad del último pedido y su fecha, y redondea a la unidad de compra.
- Pedido enviado por WhatsApp; estado *pedido → recibido → pagado*, con fecha de pago.

### 5. Empleados y horarios
- Empleados con cargo, negocio principal, color, forma y monto de pago.
- **Cronograma** semanal (por defecto) y mensual: turnos arrastrables entre días y empleados, filtro por negocio (con `@dnd-kit`, que ya usa el otro repo).
- Fechas de pago (quincena, semana…), recordatorio y registro del pago, que crea el egreso en Finanzas.

### 6. Discoteca: reservas y eventos
- Eventos especiales con fecha, nombre y cover.
- Reserva de mesa por evento: cliente, teléfono, personas, anticipo y estado (pendiente, confirmada, llegó o no llegó). Mapa de qué mesas quedan libres.

### 7. Inicio con datos útiles
- Hoy por negocio: ventas, caja abierta o cerrada y la diferencia del último cierre.
- Próximos pagos a proveedores y empleados, proveedores a los que toca pedir y saldos de las cuentas.
- Platos más vendidos y comparación con la semana pasada.

## Qué se recicla de Manejo_inventarios

| Pieza | Origen |
|---|---|
| Migraciones automáticas | `backend/src/helpers/migraciones.js` (copiado tal cual) |
| Auth JWT + roles | `middleware/auth.js` (simplificado) |
| Hora Colombia | `ahoraColombia()` de `server.js` |
| PWA con service worker propio y push | `vite.config.js` + `sw.js` |
| Sugerencia de pedido | `rutas/proveedores.js` → adaptado a consumo por conteo |
| Calendario de proveedores | `utils/calendarioProveedor.js` |
| Bolsillos / cuadre de caja | lógica de `BOLSILLOS` en `server.js` → cuentas Efectivo/Nequi/Bancolombia |
| Menú público + QR | `MenuPublico.jsx`, `qrcode` |
| Railway | `railway.json` y scripts de `package.json` |

## Cómo funciona la caja (fase 2)

1. El encargado abre la caja con la base. Por defecto se sugiere la del último cierre.
2. Toca una mesa, agrega platos y cobra. Puede dividir el pago entre efectivo, transferencia (con foto del comprobante; la del restaurante entra a Bancolombia y la de la discoteca a Nequi) y tarjeta (Bold), y la app calcula las vueltas.
3. Los gastos pagados con la plata de la caja (hielo, gas…) se registran ahí mismo y se descuentan del efectivo esperado.
4. Al cerrar, cuenta el efectivo y ve si cuadra. **La base se queda en el negocio** y se entrega el resto.
5. Yoni ve el cierre en *Cuentas por recibir* y toca **Recibí**. En ese momento se crean solos los movimientos de Finanzas:
   - ventas en efectivo, a Efectivo;
   - transferencias, a Nequi o Bancolombia;
   - tarjeta, a Bold;
   - cada gasto de caja;
   - el sobrante o faltante.

Todo, menos la recepción de Yoni y la configuración del menú, funciona sin señal.

## Cómo funcionan los pedidos (fase 3)

1. Cada proveedor se pide **cada N días** (por defecto 8) o **cuando se acabe**, con días de entrega y días de crédito.
2. Cada insumo tiene unidad de conteo (kg, und, lt…) y unidad de compra (bulto, paca, canasta…) con su equivalencia.
3. El **conteo** se hace en el celular, sin señal si hace falta, y guarda el avance por si se cierra la app.
4. Consumo de un periodo = conteo anterior + lo recibido − conteo actual. El consumo diario pesa 60 % el último periodo y 40 % el promedio de los anteriores.
5. **Sugerencia** = lo que se gasta hasta el siguiente pedido (ciclo + días de entrega) + el mínimo − lo que se estima que hay, redondeado a empaques. Sin datos suficientes se sugiere lo del último pedido.
6. El pedido se manda por **WhatsApp** al proveedor ya escrito, o solo se guarda.
7. Al llegar se marca lo recibido y el precio real (actualiza el precio del insumo). Se paga de contado (desde la caja o desde una cuenta de Yoni) o queda a crédito con fecha límite.
8. Yoni ve en Inicio las deudas con proveedores (vencidas en rojo) y a quién toca pedir.

## Cómo funciona el personal (fase 4)

1. Cada persona tiene negocio principal, color, forma de pago (por turno, semanal, quincenal o mensual), valor y, si aplica, horario fijo por día.
2. **Cronograma**: vista semanal por defecto y mensual. Las semanas se llenan solas con los horarios fijos la primera vez que se miran (desde la semana actual). Un turno fijo que se borra no vuelve a aparecer.
3. **Arrastrar**: mantener presionado un nombre de la paleta y soltarlo en un día crea el turno (con su horario fijo, el último que tuvo o uno típico del negocio). Arrastrar un turno lo mueve de día; soltarlo abajo lo quita. Tocarlo permite cambiar horas y nota. Funciona sin señal.
4. "Copiar turnos de la semana pasada" sirve para quienes no tienen horario fijo. Se avisa si alguien tiene turno el mismo día en el otro negocio.
5. **Pagos**: quincenal el 15 y el último día del mes, semanal el domingo, mensual el último día. Si entró a mitad de periodo se calcula la parte proporcional. Por turno se debe cada turno trabajado sin pagar, por negocio.
6. Yoni paga desde una cuenta (crea el egreso en Finanzas, categoría Nómina) o con la caja. El encargado ve solo a los de pago por turno y les paga con la caja; al recibir la caja, el gasto queda ligado al pago. Un pago se puede deshacer.
7. En Inicio, Yoni ve los pagos de personal vencidos, de hoy y de los próximos 3 días.

## Cómo funcionan el QR, la barra y las reservas (fase 5)

1. Cada mesa tiene su código QR (Más → Menú y mesas → Códigos QR, listo para imprimir). Al escanearlo, el cliente ve la carta del negocio sin instalar nada ni crear cuenta, y el evento del día si hay uno.
2. Si el negocio tiene activado "Recibir pedidos por QR" (La Estación sí; El Mirador no, por ahora) y la caja está abierta, el cliente arma su pedido con notas y lo envía. Llega como **por confirmar**: no suma a la cuenta hasta que el encargado lo confirma en **Pedidos**. Lo rechazado se anula y lo que nadie confirma se anula al cerrar la caja.
3. El cliente puede **llamar al mesero** o **pedir la cuenta**; aparece arriba en Pedidos con aviso (vibración y sonido) y un número en el menú.
4. **Pedidos** muestra lo que hay que preparar separado en barra y cocina (según la categoría del menú): pendiente → listo → entregado. El cliente ve en su celular cómo va cada cosa.
5. **Eventos**: uno por día, con cover opcional. El evento "de hoy" sigue vigente hasta las 6 a. m. En la caja, el botón **Cover** cobra cuántos covers entren.
6. **Reservas**: cliente, teléfono, personas, hora, mesa (ofrece el consumo mínimo de su zona) y anticipo. El anticipo entra a Finanzas en la cuenta elegida (categoría Reservas / anticipos) y confirma la reserva. La confirmación se puede mandar por WhatsApp.
7. Cuando la reserva **llega**, se abre la cuenta de su mesa con el mínimo y el anticipo. "Cobrar el mínimo" agrega la diferencia si no lo alcanzaron, y al cobrar se descuenta el anticipo.

## Cómo funcionan el Inicio y los avisos (fase 6)

1. **Inicio** (Yoni): por cada negocio, lo vendido hoy contra el mismo día de la semana pasada, el estado de la caja (abierta, por recibir, recibida, sin abrir o abierta desde ayer), la plata en mesas, el evento y las reservas de la noche, la semana contra la semana pasada al mismo día, una gráfica de los últimos 14 días (tocar una barra muestra ese día), el último cierre (cuadró, sobró o faltó) y lo que más se vende esta semana con su flecha contra la semana pasada.
2. El día de negocio termina a las 6 a. m.: una noche de discoteca que pasa de medianoche cuenta para el día en que abrió.
3. **Avisos** (campana arriba en Inicio, y en Más): lo que necesita atención ahora, en rojo lo urgente. Incluye cajas abiertas hace más de 16 horas, cajas por recibir con su diferencia, mesas llamando, pedidos por QR sin confirmar, reservas de hoy, pagos de personal vencidos o de hoy, pagos a proveedores vencidos o de hoy y a quién toca pedirle.
4. **Notificaciones al celular**, aunque la app esté cerrada. Se activan en Avisos o desde la invitación amarilla. En iPhone la app tiene que estar instalada en la pantalla de inicio (iOS 16.4 o más).
   - El encargado recibe: pedido por QR, mesa que llama o pide la cuenta, reservas del día a las 4 p. m. y caja olvidada.
   - Yoni recibe: cada cierre de caja con lo que entrega y si cuadró, caja olvidada y un resumen a las 8 a. m. con lo pendiente.
   - Al cerrar sesión, ese celular deja de recibirlas.
5. Las llaves de las notificaciones se crean solas la primera vez y quedan en la base. No hay que configurar nada en Railway.

## Instalar la app y fotos de los platos

1. **Sugerencia de instalar**: aparece arriba en el login y en la pantalla principal de cada uno (Inicio para Yoni, Caja para los encargados) mientras la app no esté instalada. En Android/Chrome el botón "Instalar" abre la ventana del navegador; en iPhone, "Cómo" explica Compartir → Agregar a inicio (también si se abrió en Chrome de iPhone o dentro de WhatsApp/Instagram). "Ahora no" la esconde 3 días.
2. **Fotos de los platos** (Más → Menú y mesas → tocar el plato): cámara o galería. La app la achica a un JPEG de máximo 900 px antes de subirla. Se guarda en la base (tabla `menu_fotos`, el disco de Railway no es permanente) y se sirve en `/api/publico/fotos/:id?v=…` con caché larga. El cliente la ve en la carta QR y, al tocarla, en grande con el botón para pedir. Solo Yoni sube o quita fotos.

## Agenda de Yoni

1. **Pestaña Agenda** (abajo, solo Yoni; Personal pasó a Más). Vista **semana** (cada día con sus tarjetas y una línea roja de "ahora") o **mes** (barras de colores; tocar un día abre su lista y "Agregar aquí").
2. **Tipos con color**: 🤝 reunión, 🎉 evento, 💸 pago, ✅ pendiente, 📌 otro. Arriba, pastillas con cuántos hay de cada uno (y la plata en pagos) que sirven de filtro.
3. **Arrastrar**: mantener presionado y soltar en otro día lo mueve (conserva la hora); soltarlo en la franja roja lo quita. Funciona sin señal.
4. **Agregar** con el + : tipo, qué es, día (Hoy / Mañana / calendario), hora o todo el día, lugar, monto (pagos), negocio, recordatorio (15 min, 1 h, 1 día antes) y repetir cada semana o cada mes (12 veces). Avisa si se cruza con otra cosa.
5. **Lo que ya sabe la app** sale solo, marcado "app": eventos de los negocios, pagos a proveedores por vencer y la nómina.
6. **Que no se le pase nada**: arriba "Lo próximo" con cuánto falta, en rojo lo atrasado (marcar hecho o pasar a hoy), tarjeta "Tu agenda hoy" en Inicio, notificación según el recordatorio y el resumen de las 8 a.m. Al marcar un pago como pagado ofrece registrar el gasto en Finanzas.

7. **Listas por actividad** (Agenda → Listas): una lista por cosa que viene ("Quince de Valentina", "Matrimonio de los Gómez") con lo que hay que conseguir o hacer. Se agrega con Enter (o pegando varias líneas), se marca con un toque y lo hecho baja a "Listo". Puede tener fecha o ir enlazada a un evento de la agenda (que muestra "2/6"); se copia para el próximo evento parecido, se desmarca todo para reusarla o se archiva. Si la actividad es hoy o mañana y falta algo, sale en Avisos y en el resumen de las 8 a.m.

8. **Compartir una lista** ("Compartir con los del evento"): un enlace para el grupo de WhatsApp. Lo abren sin usuario ni clave (`/l/<enlace>`), ven lo que falta y piden cosas con su nombre: a Yoni le llega notificación, queda en la lista con "Lo pidió Ana" y sale en Avisos hasta que la abre. Si él da el permiso, el encargado de la actividad también marca lo que consigue (y a Yoni le avisa cuando queda todo). "Cambiar enlace" invalida el anterior; "Dejar de compartir" lo apaga.
9. **A la mano**: en Inicio, debajo de "Tu agenda hoy", las listas con cosas pendientes a un toque. En Android, al mantener presionado el ícono: Agregar a la agenda, Nueva lista, Mis listas y Caja.

## Restaurante: plano, platos con opciones y cocina (dic 2026)

1. **Plano de mesas** (Caja): cada mesa es un cuadro en un rectángulo que imita el salón. "Acomodar" deja arrastrarlas con el dedo y cambiarles forma (cuadrada, redonda, larga, alta) y tamaño; se guarda en % (`mesas.pos_x/pos_y/ancho/alto/forma`), así se ve igual en cualquier teléfono. Lo pueden acomodar Yoni y el encargado. Colores: libre, ocupada (total y minutos), verde con 🔔 cuando la cocina tiene algo listo, "QR" si pidieron por el código y 🍳N con lo que está en cocina. Con zonas, una pestaña por zona. Hay vista de lista para quien la prefiera.
2. **Platos con opciones** (Más → Menú y mesas → plato): presentaciones con su precio (Normal, Media…), ingredientes que se pueden quitar ("Sacarlos de la descripción" los propone) y adiciones que se cobran. Cada ingrediente puede ir en todas las presentaciones o solo en algunas. El precio lo calcula el servidor (`helpers/platos.js`); el teléfono hace la misma cuenta para mostrarla sin señal.
3. **Panel del mesero** (la cuenta de la mesa, el mismo de caja): "Para: La mesa | 1 | 2 | +" dice a quién va cada plato (puestos), para llevar plato y bebida de cada persona juntos. Tocar un plato sin opciones lo anota; con opciones abre la hoja para elegir presentación, quitar ("SIN"), adiciones, notas rápidas y cantidad. Lo anotado queda amarillo "Por enviar" (guardado en el teléfono) hasta tocar **Enviar a cocina**, que crea una comanda numerada (`comandas`) con todo junto. Cada plato muestra su estado: En cocina N min → 🔔 Listo (tocar al entregar) → Entregado. Al cobrar, todo queda entregado. Sin señal la comanda se guarda y se envía sola.
4. **Pantalla de cocina** (`/k/<enlace>`, se saca en Menú y mesas → "Pantalla de cocina"): sin usuario ni clave, para un celular viejo, tableta o televisor. Letra grande ajustable, un cuadro por comanda con mesa, número y minutos (amarillo a los 15, rojo a los 25), "SIN …" en rojo, adiciones en amarillo, notas resaltadas. Se toca cada plato o "Todo listo"; al mesero le llega notificación "Mesa X: listo para llevar" y la mesa se pone verde. Suena al llegar comanda nueva y no deja apagar la pantalla. "Ya salieron" permite deshacer. Solo muestra lo de categorías con destino cocina (las bebidas van a barra). "Cambiar enlace" invalida el anterior.
5. **Mientras no hay pantalla**: al enviar, "Ver en grande" muestra la comanda en letra grande para enseñarla en la ventanilla, o "Enviar por WhatsApp" la manda al celular de la cocina.
6. **Por QR**: el cliente también elige presentación, quita ingredientes y agrega adiciones; el mesero confirma en Pedidos y entra a la cocina como comanda "QR". Funciona igual pida o no por QR.
7. La discoteca (sin categorías de cocina) sigue anotando directo a la cuenta, sin el paso de "Enviar".

## El salón del encargado y los domicilios (17 dic 2026)

- **Plano aéreo con estados.** Cada mesa tiene un color: verde = hay comida lista para llevar; naranja = piden la cuenta, llaman al mesero o pidieron por QR (titila); azul = esperando la comida (con minutos); amarillo = sentados sin pedir; rayado gris = ya pagaron, falta limpiar; blanco = libre. Arriba hay un resumen con cuántas mesas hay en cada estado.
- **Mesas con nombre.** En El Mirador las mesas no tienen número: se llaman por lo que tienen cerca (Loro, Colores, Poste 1, Poste 2, Ventana 1–3, Ventilador, Centro). En "Acomodar" se crean, renombran, mueven y quitan mesas, y se dibujan ventanas, postes, cuadros, barra, entrada, cocina, plantas y paredes como referencia. El encargado también puede hacerlo.
- **Cuadrícula.** En "Acomodar" se elige de cuántas mesas es el salón (El Mirador: 3 de ancho × 4 de fondo). Todo el negocio es un solo plano, "General". No todas las celdas tienen mesa.
  - Las mesas se arrastran de celda en celda. Si se sueltan sobre otra mesa, se cambian de puesto.
  - También se puede tocar una mesa y luego la celda vacía a donde va. Tocar una celda vacía (+) sin nada elegido pone una mesa nueva ahí.
  - Cada celda es una mesa de 80×80. Una mesa con nombre se arma juntando varias: se elige cuántas de ancho × de fondo (El Mirador: de a 2 o de a 3) y en el plano se ven las uniones. Formas: cuadrada o redonda; en la discoteca también sofá y periquera.
  - La entrada, las ventanas, los cuadros y demás elementos se arrastran libres (al acomodar quedan encima de las celdas). El ventilador se quitó: está en el techo. Las ventanas se ubican una vez (en el salón no se mueven).
  - **Zonas de la discoteca.** En "Acomodar → Zonas" se elige una zona (VIP, Pista, Barra… o "+ Zona" con su consumo mínimo) y se tocan las celdas que le tocan, como pintando. Cada mesa queda en la zona de la celda donde empieza. En el restaurante no hay zonas.
- **Mesas y zonas para los encargados.** Sebas, David y Laura pueden crear, renombrar, quitar y acomodar mesas (y Laura, zonas y su consumo mínimo), pero solo de su propio negocio: el servidor rechaza cualquier cambio en otro negocio. Lo hacen desde Caja → Acomodar o desde Más → Mesas (Mesas y zonas en la discoteca). El menú y los precios siguen siendo solo de Yoni.
- **Juntar mesas.** Para grupos grandes, desde la cuenta (botón de juntar) se escogen las mesas libres que se unen; quedan con una sola cuenta y en el plano dicen "+ Centro". Ahí mismo se puede pasar la cuenta a otra mesa.
- **Por limpiar.** Al cobrar, la mesa queda "por limpiar" hasta que alguien toque "Ya está limpia" (o lleguen clientes nuevos).
- **Domicilios por WhatsApp.** Dos caminos: (1) "+ Domicilio" con celular, nombre, dirección y forma de pago, y se anotan los platos como en una mesa; (2) el cliente pide solo por el enlace `/d/…`, que muestra el menú de hoy y toda la carta, y llega a Pedidos para confirmar. La lista de domicilios muestra en qué va cada uno hasta tocar "Salió el domicilio".
- **Menú del día.** Se escribe en la mañana ("Usar el último" lo copia del día anterior) y se manda con Copiar o WhatsApp junto con el enlace.

## Mi día, ciclo del menú y accesos (17 dic 2026)

- **Accesos.** La migración 014 crea `sebas@elmirador.com`, `david@elmirador.com` y `laura@laestacion.com` con una contraseña inicial sencilla (se les entrega en persona). No importan las mayúsculas. Mientras sigan con esa contraseña, la app les muestra un aviso para ponerse una propia (Más → Cambiar mi contraseña). En Usuarios, Yoni toca a una persona para ponerle una contraseña nueva o quitarle el acceso.
- **Mi día (pestaña del encargado).**
  - Tareas de todos los días, agrupadas en Al abrir / Durante el día / Al cerrar, para marcar (queda quién y a qué hora).
  - "Lo que surgió", para lo que aparece en el día. Lo que no se hace sigue saliendo los días siguientes.
  - La lista de todos los días la cambian el encargado o Yoni. Yoni la ve en Más → Día de los encargados, por negocio y por día.
- **Lo que se trajo (lo paga Yoni).**
  - Se anotan legumbres, tienda de al lado, mercancía u otro, con valor y detalle.
  - Abajo sale cuánto debe Yoni por cada cosa y desde qué día. Cuando Yoni toca "Pagué", esa cuenta queda en cero.
- **Lo que se compra afuera (café).** En el plato se pone "Se compra afuera a $…". En Mi día sale cuántos se vendieron hoy y cuánto hay que pagar allá.
- **Ciclo del menú del día.**
  - Se arman los días del ciclo con sus platos y lo que incluye cada uno, desde qué fecha empieza y si los domingos cuentan.
  - Muestra qué día toca hoy y hasta qué fecha alcanza: amarillo cuando falta poco, rojo si ya terminó. Tiene el botón "Repetir el ciclo".
  - El menú del día se llena solo con el del ciclo (se puede cambiar antes de mandarlo) y el enlace de domicilios lo muestra.
- Los domicilios los lleva el encargado de turno y no tienen cobro aparte.

## Tutorial dentro de la app

1. **Más → "Cómo se usa"** abre el tutorial con capturas de cada pantalla. Yoni ve el suyo y puede cambiar al de los encargados; los encargados solo ven el suyo (el servidor no les entrega el de Yoni).
2. **Botón "?"** arriba en cada pantalla: abre directo el paso de esa pantalla, según quién esté usando la app.
3. Pesa 2-3 MB por las capturas, así que no se baja con la app: se carga la primera vez que se abre y queda guardado para verlo sin señal.
4. Los textos y capturas están en `herramientas/tutorial` (ver su LEEME). Si una pantalla cambia, se vuelven a tomar las capturas y a construir.

## Fases

1. **Base + Finanzas**: estructura, login, esquema completo y finanzas rápidas. ✅
2. **Caja diaria y comandas**: apertura y cierre, mesas, cuentas y menú interno. ✅
3. **Proveedores, inventario y sugerencias**. ✅
4. **Empleados, cronograma y nómina**. ✅
5. **Menú QR público, barra y reservas de la discoteca**. ✅
6. **Inicio con indicadores y notificaciones**. ✅
7. **Pizzería**: espera la aprobación del dueño. Funcionará igual que los otros negocios: encargada, caja con base y devuelta, menú QR por mesa.

## Respuestas de Yoni (2 dic 2026)

- Entran solo Yoni (admin) y los dos encargados: Sebastián en **El Mirador** (restaurante) y Laura en **La Estación** (discoteca).
- Inventario solo de insumos; los platos no descuentan ingredientes.
- Proveedores: unos se pagan contra entrega y otros a crédito (`dias_credito`).
- Empleados por turno o quincenales. La mayoría tiene horario fijo, que llena la semana sola, y el resto se asigna a mano.
- Cuentas: el efectivo va directo a Yoni. Las transferencias del restaurante entran a **Bancolombia** y las de la discoteca a **Nequi** (cambió el 2026-12-22; antes era al revés). No se escoge al cobrar, y la tarjeta entra por **Bold**.
- Sin propina.
- La Estación tiene zonas con consumo mínimo, las reservas guardan su consumo mínimo y algunos eventos cobran cover.

## Carta de El Mirador (17 dic 2026)

- **Carta cargada** desde la impresa: Desayunos (con precio), Almuerzos (Bandejas con sus 6 opciones, Bandeja paisa, Menú del día, Secos, Cazuela, Picada personal), Menú infantil, Bebidas y Adiciones. Solo se agrega lo que no exista con el mismo nombre. Las fotos quedan pendientes.
- **Precio en blanco (0) = falta ponerlo.** En la caja sale gris con "Falta precio" y no se deja vender; en la carta del QR y en el enlace de domicilios no aparece. Yoni lo llena en Más → Menú y mesas.
- **Quitar ingredientes:** cada plato trae su lista de lo que lleva (Bandeja paisa: arroz, frijoles, chicharrón…) y el mesero toca lo que el cliente NO quiere. No cambia el precio.
- **Adiciones:** los productos de la categoría Adiciones (porción de arroz, huevo, maduro…) se pueden sumar a cualquier plato de la cocina con su precio de la carta; un solo precio para todos los platos. Además, cada plato puede tener sus adiciones propias con otro precio (en el plato → Adiciones). La cocina ve "+ porción de arroz" en el pedido. Cualquier categoría de cocina se puede marcar "Usar como adiciones".

## Menú en manos de los encargados y cambios en pedidos (17 dic 2026)

- **Menú y precios.** Sebas, David y Laura entran a Más → Menú y mesas y pueden crear, cambiar y quitar platos, precios, presentaciones, ingredientes, adiciones, categorías y fotos, solo de su propio negocio (el servidor rechaza cualquier cambio en otro). Los códigos QR y el enlace de la pantalla de cocina siguen siendo de Yoni.
- **Cambiar un plato ya pedido.** En la cuenta, tocar el nombre de un plato ya enviado (✎) abre el mismo cuadro de cuando se pidió: se cambia la presentación, lo que se le quita, las adiciones, las notas o la cantidad, y el precio se recalcula. En la pantalla de cocina sale marcado **CAMBIÓ**; si ya estaba listo, vuelve a pendiente. Un plato ya entregado no se cambia: se quita y se pide el nuevo.

## Carta pública y zona de juegos
- Cada negocio tiene un enlace fijo de carta (`/carta/<carta_token>`) para ver el menú sin pedir. En Más → "Carta y juegos" Yoni y los encargados lo ven, lo copian o lo comparten por WhatsApp.
- En esa misma pantalla se diseña la carta: portada, logo, estilo (Pueblo, Claro, Noche), frase, horario, dirección, teléfono, WhatsApp, Instagram, Facebook y mensaje destacado. La carta de la mesa (QR), la de domicilios y la de ver usan el mismo diseño.
- La zona de juegos se trajo del ERP de inventarios (memoria, culebrita, fruta, toque, cálculo, tres en raya también entre dos celulares, dominó, reloj de ajedrez, anotador de cartas, tiro al blanco y ping pong). Se entra desde la carta; "Volver" regresa a la carta de donde vino (mesa o domicilio).
- Podio semanal por negocio, premio para el campeón (código que se valida en "Carta y juegos"), moderación de nombres y un interruptor para apagar los juegos.

## Cocina con timbre, bebida del día y propinas
- Pantalla de cocina rediseñada: cabecera con reloj y contadores (pedidos y cuántos van tarde), cada comanda con franja de color según la espera (azul, amarillo a los 15 min, rojo a los 25), ícono de dónde vino (mesero, QR, domicilio), barra de avance y la bebida del día de cada plato.
- Timbre (ver también "Probar el timbre" abajo): suena al tocar "Empezar" (así el navegador lo deja sonar después) y cada vez que entra una comanda. Suena un solo tono por pedido nuevo (no se repite). Sale un aviso amarillo "¡Pedido nuevo!" y la comanda queda marcada NUEVO hasta que alguien la toque o pase un minuto. En televisores y computadores suena con Web Audio (más confiable que un archivo de audio); en iPhone se usa primero un <audio> para que suene aunque esté en silencio. El botón "Probar sonido" de la cabecera hace sonar el timbre para revisar el volumen del televisor. Si el navegador lo bloquea, sale un aviso para activarlo con un toque.
- Bebida del día: en Caja → Menú del día se escriben las bebidas de hoy (sugerencias: mora, maracuyá, guayaba, limonada, guandolo…). Los platos marcados con "Incluye la bebida del día" (en El Mirador: Bandejas, Secos y Menú del día) piden elegir una al mesero y al cliente del QR o domicilio. Sale en la cuenta, en la cocina y en el mensaje de WhatsApp. Si hoy no hay bebidas escritas, no se pregunta.
- Servicio (propina): al cobrar el encargado le pregunta a la mesa y marca la casilla "¿Desea agregar el servicio?": se suma el 5 % de la cuenta (menos descuento, redondeado a $100) y se elige cómo lo pagaron. (Antes eran chips de 10 % u otro valor.) No cuenta como venta ni entra al cuadre de caja: las de efectivo se separan para repartir y las de tarjeta o transferencia entran a Finanzas como "Propinas del equipo" cuando Yoni recibe la caja. Se ven en Caja y al cerrar.

## Domicilios completos
- El cliente elige "A domicilio" o "Lo recojo". Para domicilio pide nombre, celular (10 números), dirección, barrio o vereda y punto de referencia; además para cuándo (lo antes posible u hora), cómo paga y, si es efectivo, con cuánto paga para llevar las vueltas. Hay un campo de notas.
- Antes de enviar muestra pedido + domicilio + total. El costo del domicilio, la zona y el tiempo de entrega se configuran en Más → Carta y juegos → Domicilios. El envío entra a la cuenta como una línea "Domicilio (envío)" que se puede quitar; si se cambia a "Recoge en el local" se anula sola.
- En la cuenta del domicilio: dirección con barrio y referencia, botones Llamar, WhatsApp, Mapa y "Para el domiciliario" (copia un texto con todo lo que necesita), y Editar para corregir cualquier dato. El mesero que crea un domicilio usa el mismo formulario.

## Para llevar, pedidos editables y varios meseros
- Para llevar: en Caja hay un botón "Para llevar" (cliente que espera y se lo lleva). En cualquier cuenta se puede marcar "Todo es para llevar", o solo algunos platos con el chip 🥡 Llevar o dentro del plato. Los domicilios siempre salen para empacar. La cocina ve "TODO PARA LLEVAR", "EMPACAR PARA DOMICILIO" o "🥡 PARA LLEVAR" en el plato.
- Pedidos editables (solo el personal): tocando un plato ya pedido se cambia cómo va, la cantidad, para quién (puesto), si es para llevar, o se cambia por otro plato ("Cambiar por otro plato"). Si ya estaba en la cocina, allá sale CAMBIÓ con lo que era antes y suena un tono; si se quita, sale tachado "QUITARON ESTE PLATO" por 10 minutos. Si toda la comanda se cancela, la cocina la quita con "Entendido". En Pedidos se pueden corregir cantidades antes de confirmar.
- Varios meseros: cada celular avisa qué cuenta tiene abierta. Si otro está en la misma mesa sale "👥 David también tiene abierta esta cuenta y está anotando 2 cosas sin enviar", y en el plano la mesa muestra ✍️ con el nombre. Si dos abren la misma mesa libre a la vez, el segundo entra a la cuenta del primero. Cada cuenta muestra quién la abrió y quién mandó el último pedido.
- Carta sin pedidos: el QR de la mesa y el enlace de la carta son solo para ver (Yoni no quiere pedidos desde la carta). Llamar al mesero / pedir la cuenta tiene su propio interruptor en Códigos QR. Los clientes que escriben por WhatsApp piden con el enlace de domicilios (ve el menú del día), que está en Caja → Domicilios → Menú del día y en Más → Carta y juegos.
- Formulario de domicilio de la caja: muestra el costo del envío con opción de no cobrarlo, la zona y el tiempo, y avisa si falta dirección, barrio o el celular está incompleto.

## Rol mesero y códigos QR para imprimir
- Mesero: se crea en Más → Usuarios con el rol "Mesero" y su negocio (obligatorio). Tiene todo lo que no es plata: Caja, Pedidos (listo / entregado / todo entregado, confirmar pedidos del QR, llamados), Mi día (marcar y anotar tareas; no ve "lo que se trajo"), el menú del día y sus bebidas (Caja → Domicilios) y el ciclo del menú, Agotados (solo marca agotado / disponible), Reservas (anotar, editar y marcar llegada; sin eventos ni anticipos), Carta y juegos (ver y compartir la carta y entregar premios) y su tutorial. Abre mesas, para llevar y domicilios, anota y edita pedidos, los envía a la cocina, marca entregado, mesa limpia y atiende llamados. No cobra (ve "Para cobrar, avísale al encargado"), no abre ni cierra caja, no registra gastos ni cover, no ve plata del turno, servicio, finanzas, compras, inventario ni nómina, no cambia precios, platos ni el plano, y puede anular cuentas; si tienen platos debe escribir el motivo (columna motivo_anulacion) y le llega un aviso al encargado y a Yoni. El servidor lo hace cumplir con una lista de rutas permitidas (middleware/auth.js): lo demás responde "Eso lo hace el encargado".
- Códigos QR: si en el negocio el QR no deja pedir ni llamar al mesero, hay un solo QR para todo el local (la carta); si alguna de las dos está prendida, cada mesa tiene su QR. "Descargar PDF para imprimir" baja un PDF A4: por mesa, 6 tarjetas por hoja con líneas de corte; único, un afiche grande más una hoja con 6 copias. Los QR por mesa ya impresos siguen sirviendo (muestran la carta).

## Colores y relojes del plano de mesas
- Blanco: libre. Gris rayado: por limpiar. Amarillo: sentados sin pedir (reloj desde que se abrió). Naranja que late: llaman al mesero, piden la cuenta o hay pedido por QR (reloj desde el llamado). Azul: esperando la comida (🍳 platos en cocina y reloj desde el plato más viejo). Verde que late: comida lista para llevar a la mesa (reloj desde que la cocina la sacó). Lila: ya les entregaron todo (🍽 reloj desde la última entrega y el total).
- Se pone en rojo (borde y reloj) cuando lleva mucho: lista sin llevar 5 min, llamado sin atender 5 min, sentados sin pedir 10 min, en cocina 25 min (a los 15 el reloj se pone ámbar, igual que en la cocina). Los límites están en TARDE (componentes/PlanoMesas.jsx).
- Si otro mesero está anotando en esa mesa sale una etiqueta "✍️ nombre" encima, sin tapar el reloj.

## Cambiar el rol de un usuario
- En Más → Usuarios, tocando a la persona: elegir Encargado, Mesero o Admin y el negocio, y "Guardar el cambio de rol". Nadie se cambia el rol a sí mismo.
- El servidor ya no confía solo en el token (dura 30 días): revisa rol, negocio y si está activo contra la base, con un caché de 20 s. Si cambió, responde con un token nuevo en la cabecera X-Token-Nuevo; la app lo guarda, avisa y vuelve a cargar con lo que le toca. Quitarle el acceso también corta la sesión abierta de una vez (antes seguía entrando hasta que venciera el token).

## Borrar usuarios y probar el timbre
- Borrar usuario (Más → Usuarios → la persona → Borrar usuario): si nunca registró nada se borra del todo; si ya tiene historia (cuentas, caja, gastos) queda marcado como borrado (columna borrado_en): no entra, no sale en la lista, su usuario queda libre para crear otro y los registros viejos conservan su nombre. Nadie se borra a sí mismo.
- Probar el timbre (cocina → Probar sonido): tres formas de sonar. Sonido 1 = archivo /timbre.mp3 con el reproductor del navegador (la más compatible y la que va primero), Sonido 2 = Web Audio, Sonido 3 = tono armado en el navegador (sin conexión). Se toca cada una y "Usar este" deja guardada en ese aparato la que se oye. Hay "Datos técnicos" (estado de cada forma y navegador) para saber qué pasa si ninguna suena. En emuladores y algunos TV, Web Audio dice que sonó pero no sale nada: por eso ahora va primero el mp3.

## Opciones para elegir, bebidas por persona y entregar desde la mesa
- Opciones para elegir una (editor del plato → "Opciones para elegir una"): grupos como Sabor (gaseosa, jugo) o Proteína (porción de carne), cada opción con recargo opcional. Se guardan en menu_ingredientes con tipo 'opcion' y grupo. Quien pide tiene que elegir una de cada grupo (el servidor lo exige). Una adición de la carta con opciones sale como "Porción de carne (Res)", "(Cerdo)"… en el plato. La cocina ve la opción en grande.
- Varios del mismo plato con bebida del día (o con un solo grupo de opciones): al subir la cantidad salen contadores por bebida/sabor (2 mora, 1 maracuyá…); tocar el nombre suma una y sube la cantidad si hace falta. Al agregar se separa en una línea por bebida/sabor. Solo al pedir nuevo (al editar un plato ya pedido se elige una).
- En la cuenta de cada mesa, cada plato tiene sus botones: en cocina/barra → Listo o Entregado; listo → Entregado; entregado → Deshacer. Ruta POST /caja/cuentas/:ref/estado-items (también para el mesero).

## Cuentas anuladas fuera de la cocina
- Al anular una cuenta, sus platos en cocina, barra o por confirmar pasan a anulados y desaparecen de la pantalla de cocina y de Pedidos (sin el tachado de 10 minutos que sí sale cuando se quita un solo plato). La cocina y Pedidos además ignoran cualquier plato de una cuenta anulada.

## Tutoriales por rol
- Hay uno por rol en backend/tutoriales: yoni.html (admin), encargados.html y meseros.html. Cada usuario solo puede abrir el suyo (/api/ayuda/:rol); Yoni puede ver los tres ("El mío · Encargados · Meseros").
- Incluyen el plano con colores y relojes, platos con opciones y bebidas por persona, listo / entregado por plato y anular con motivo, el servicio del 5 %, la pantalla de cocina y probar el sonido, Mi día, roles de usuarios, opciones en el menú y los QR (uno o por mesa). El de meseros además: su pantalla, Agotados y Más.
- El servidor guarda el tutorial en memoria: después de cambiarlo hay que reiniciar.
