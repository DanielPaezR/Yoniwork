# YoniWork

PWA para el celular con la que Yoni administra el restaurante, la discoteca y, pronto, la pizzería: finanzas (Efectivo, Nequi, Bancolombia), caja diaria, mesas y menú, proveedores e inventario, personal y reservas.

Funciona **sin conexión**: lo esencial queda guardado en el celular (IndexedDB) y lo que se registre sin señal se envía solo cuando vuelve la conexión, sin duplicar nada.

El plan completo y las fases están en [PLAN.md](PLAN.md).

## Estado

| Módulo | Estado |
|---|---|
| Login, roles y negocios | ✅ |
| Finanzas: ingresos, gastos y traslados con negocio y categoría; saldos, comparaciones y datos de interés | ✅ |
| Funciona sin conexión (caché y cola de envío) | ✅ |
| Caja diaria: apertura con base, cuentas por mesa, cobro dividido, gastos de caja, cierre con cuadre y recepción por Yoni | ✅ |
| Menú, zonas y mesas (configuración) y usuarios de los encargados | ✅ |
| Proveedores, inventario, conteos, pedidos sugeridos por WhatsApp y deudas con proveedores | ✅ |
| Personal: cronograma semanal/mensual arrastrando turnos, horarios fijos y pagos por turno, semana, quincena o mes | ✅ |
| Menú QR por mesa con pedidos a la barra, llamados al mesero, eventos con cover y reservas con anticipo y consumo mínimo | ✅ |
| Inicio con ventas de hoy y de la semana por negocio, gráfica de 14 días y platos que más salen | ✅ |
| Centro de avisos y notificaciones al celular (Web Push) | ✅ |
| Pizzería | Cuando el dueño la apruebe |

El esquema de la base de datos ya incluye todos los módulos (`backend/migrations/001_esquema_inicial.sql`).

## Tecnología

React 18 + Vite (PWA) · Node + Express 5 · PostgreSQL · Railway (un solo servicio)

## Correr en local

```bash
cp backend/.env.example backend/.env   # y completa los datos
npm install --prefix backend
npm install --prefix frontend
npm run dev:backend    # API en :5000, migraciones automáticas
npm run dev:frontend   # app en :5173 (redirige /api al backend)
```

## Despliegue en Railway

1. Crear un proyecto con este repositorio y agregarle **PostgreSQL**.
2. En las variables del servicio: `DATABASE_URL` (referencia a la del Postgres), `JWT_SECRET`, `ADMIN_USUARIO` y `ADMIN_PASSWORD`.
3. Railway usa `railway.json`: compila el frontend y arranca `backend/server.js`, que sirve la API en `/api` y la app en todo lo demás.

Las migraciones se aplican solas al arrancar. Para cambiar la base se crea `backend/migrations/NNN_nombre.sql` con el número siguiente; nunca se edita una migración ya aplicada.
