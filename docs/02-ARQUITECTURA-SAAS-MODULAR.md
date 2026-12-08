# 02. Arquitectura del SaaS POS & Mini-ERP Modular

## 1. Visión de Producto: Mini-ERP Modular Activado por Planes

En lugar de construir proyectos separados (POS, Mini-ERP, Tienda Web), el sistema se diseña como **una sola plataforma multi-tenant modular** orientada a MYPEs, donde cada empresa cliente (`Empresa`) tiene activados únicamente los módulos correspondientes a su plan o add-ons contratados (mismo patrón probado en tu SaaS escolar).

### Catálogo de Módulos Activables (`CodigoModulo`)

| Código de Módulo | Fase | Capacidad |
| :--- | :--- | :--- |
| `POS_CORE` | **V1** | Punto de venta rápido, variantes, comodines, descuentos por rol, tickets 80mm, PWA offline-first |
| `INVENTARIO_BASE` | **V1** | Productos, categorías, multi-sucursal, stock mínimo, ajustes y transferencias simples |
| `CAJA_TURNOS` | **V1** | Apertura, movimientos manuales de caja, billeteo, cierre/arqueo, Reporte Z |
| `REPORTES_CORE` | **V1** | KPIs de ventas, ticket promedio, métodos de pago, top productos, historial paginado |
| `COMPRAS_KARDEX` | **V2** | Proveedores, órdenes/facturas de compra, costo promedio, Kardex trazable y margen/utilidad real |
| `FINANZAS_MYPE` | **V3** | Ventas al crédito (CxC), pagos a proveedores (CxP), gastos operativos y flujo de caja neto |
| `FACTURACION_ELECTRONICA` | **V4** | Series y correlativos, integración PSE/OSE (Boletas, Facturas, Notas de Crédito) |
| `TIENDA_WEB` | **V4** | Catálogo público por tenant (`disponible_web`) y recepción de pedidos online sobre el mismo stock |

### Regla de Lanzamiento (Evitar Sobre-ingeniería)
* **Día 1 (Base de datos):** El esquema soporta desde el inicio campos clave (`precioCosto`, `MovimientoInventario`, `PagoVenta`, `cajaTurnoId`, `clientUuid`, `EmpresaModulo`).
* **V1 Comercializable:** Se implementa y despliega primero **V1 (`POS_CORE` + `INVENTARIO_BASE` + `CAJA_TURNOS` + `REPORTES_CORE`)**.
* **V2–V4:** Se construyen incrementalmente sin refactorizar el core ni migrar datos de clientes ya en producción.

---

## 2. Stack Tecnológico Unificado (Full TypeScript)

### Backend (`apps/api`)
* **Framework:** NestJS + TypeScript estricto.
* **ORM & BD:** Prisma ORM + PostgreSQL 15/16.
* **Validación:** `ValidationPipe` global + DTOs (o esquemas compartidos con Zod).
* **Seguridad:**
  * JWT Access Token (corto, ej. 15m) + Refresh Token rotativo.
  * `JwtAuthGuard` global por defecto (`@Public()` explícito para `/auth/*` y `/health`).
  * `RolesGuard` + `ModuleGuard` (`@RequireModule('COMPRAS_KARDEX')` que verifica en BD/caché si el tenant tiene activo el módulo).
  * `SuperAdminGuard` separado para el panel interno de gestión de tenants/planes.
* **Storage:** SDK S3 (`@aws-sdk/client-s3`) apuntando a **Cloudflare R2** con URLs prefirmadas o subida controlada (validación MIME + tamaño máximo).

### Frontend (`apps/web`)
* **Framework:** React + TypeScript + Vite.
* **UI & Estilos:** Tailwind CSS + `shadcn/ui` + Lucide React.
* **Routing:** `react-router-dom` con rutas protegidas por rol y por módulos activos del tenant.
* **Estado y Datos:**
  * `Zustand` para estado operativo inmediato (sesión, sucursal activa, caja activa, carrito POS).
  * `TanStack Query` para caché, revalidación y paginación server-side de catálogos, historial y reportes.
  * `React Hook Form` + `Zod` para formularios robustos sin `alert()`/`confirm()` nativos (usando Toasts y AlertDialogs).
* **Offline-First PWA:**
  * `vite-plugin-pwa` (Workbox) para assets estáticos.
  * `idb` (IndexedDB) particionado por `empresaId` y `sucursalId` (para evitar mezcla si cambian de cuenta/tienda en el mismo navegador).

### Contratos Compartidos (`packages/shared`)
* Enums (`MetodoPago`, `RolUsuario`, `CodigoModulo`, `TipoComprobante`), esquemas Zod y tipos de respuesta consumidos tanto por NestJS como por React para eliminar desincronizaciones entre frontend y backend.

---

## 3. Estrategia de Aislamiento Multi-Tenant en PostgreSQL + Prisma

Se utiliza el modelo **Shared Database, Shared Schema con `empresaId`** (óptimo para 10–100+ MYPEs en un VPS con recursos acotados):

1. **Regla de columna obligatoria:** Toda tabla de negocio lleva `empresaId` indexado (`@@index([empresaId])` y llaves compuestas donde aplique).
2. **Contexto por petición (`AsyncLocalStorage`):** Un interceptor/middleware extrae `empresaId`, `usuarioId` y `rol` exclusivamente del JWT verificado (nunca del body/query del cliente) y los guarda en contexto asíncrono.
3. **Prisma Client Extension (Interceptor de ORM):** Extiende `PrismaClient` para inyectar automáticamente `where: { empresaId }` en lecturas/actualizaciones/borrados y `data.empresaId` en creaciones, reduciendo al mínimo el riesgo de olvidos en servicios.
4. **Nivel adicional (opcional recomendado):** Políticas **Row-Level Security (RLS)** en PostgreSQL dentro de transacciones (`SET LOCAL app.current_empresa_id = '...'`) para blindaje en profundidad.

---

## 4. Motor Transaccional, Offline-First y Cuadre de Caja Blindados

### Venta Online (`POST /ventas`)
1. Transacción Prisma (`prisma.$transaction`) con bloqueo pesimista de filas de inventario (`SELECT ... FOR UPDATE` en los `inventario` involucrados).
2. Lectura de `ConfiguracionEmpresa` (límite de descuento por rol, stock negativo permitido, venta rápida habilitada, tasa IGV).
3. Verificación en servidor de precios vigentes de cada `Variante` y cálculo exacto de subtotales, descuentos y suma de `pagos` (`PagoVenta`).
4. Validación de que el usuario tiene un `CajaTurno` en estado `ABIERTA` en esa `sucursalId`, vinculando `venta.cajaTurnoId`.
5. Actualización de `Inventario` + inserción en `MovimientoInventario` (Kardex tipo `VENTA`).

### Venta Offline & Sync (`POST /ventas/sync`)
1. El frontend solo envía a cola IndexedDB ante **fallo de red real** (`!error.response`) o `502/503/504`, nunca ante errores `4xx`.
2. Cada venta offline incluye `clientUuid` (UUID v4 generado en cliente), `cajaTurnoId` y `fechaEmisionLocal`.
3. En `POST /ventas/sync`, el backend procesa venta por venta de forma idempotente:
   * Si `(empresaId, clientUuid)` ya existe -> se omite sin error y se devuelve como ya sincronizada.
   * Si el descuento de stock deja `cantidad < 0` -> no bloquea la sincronización (para no perder ventas ya cobradas físicamente), pero marca `estadoSincronizacion = COMPLETADO_CON_ALERTAS`.

---

## 5. Despliegue en VPS con Coolify + Docker + Cloudflare R2

* **Aislamiento de infraestructura:** Desplegar el ecosistema POS/Mini-ERP en un **VPS dedicado** (separado del VPS del SaaS Escolar que entra en producción en marzo), gestionado igualmente con **Coolify**.
* **Un solo PostgreSQL por VPS:** Base de datos lógica dedicada (`db_pos_saas`) con pool limitado en Prisma (`connection_limit=10` por réplica de API) o **PgBouncer**.
* **CI/CD sin saturar CPU del VPS:** Compilar imágenes Docker (`api` con `node:22-slim` y `web` con Nginx estático) en **GitHub Actions** hacia **GHCR**, y configurar Coolify para hacer `pull` de la imagen lista.
* **Migraciones seguras:** Ejecutar `npx prisma migrate deploy` en el entrypoint/pre-deploy de la API (nunca `db push` ni `synchronize` en producción).
* **Archivos:** Logos, avatares y fotos de productos directos a **Cloudflare R2**; disco SSD reservado solo para sistema operativo, contenedores y PostgreSQL.
