# 04. Plan de Ejecución por Fases y Slices

Estrategia de desarrollo incremental diseñada para avanzar con **seguridad, verificación continua y sesiones acotadas** (1 slice por bloque de trabajo, sin desbordar contexto).

---

## Fase 0 — Cimientos del Monorepo, Schema y Shell Visual

### Slice 0.1 — Scaffolding del Monorepo `pnpm` y `packages/shared`
* **Objetivo:** Dejar la estructura base del monorepo compilando en TypeScript estricto.
* **Entregables:**
  * `package.json` raíz + `pnpm-workspace.yaml` (`apps/*`, `packages/*`) + `tsconfig.base.json`.
  * `packages/shared`: enums (`EstadoGeneral`, `EstadoEmpresa`, `CodigoModulo`, `RolUsuario`, `TipoDocumentoIdentidad`, `EstadoProducto`, `TipoMovimientoInventario`, `EstadoCaja`, `TipoMovimientoCaja`, `MetodoPago`, `EstadoVenta`, `EstadoSincronizacion`, `UnidadMedida`, `TipoComprobante`), mapa de permisos por rol y utilidades/schemas base Zod.
  * Esqueleto inicial de `apps/api` (NestJS) y `apps/web` (Vite + React + Tailwind CSS v4).
* **Verificación:** `pnpm install`, `pnpm --filter @saas-erp/shared build`, arranque básico de `api` y `web` sin errores de TypeScript.

### Slice 0.2 — Base de Datos PostgreSQL 18, Prisma Schema, Migración Inicial y Seed
* **Objetivo:** Materializar el modelo de datos multi-tenant en PostgreSQL local.
* **Entregables:**
  * `apps/api/prisma/schema.prisma` consolidado desde `docs/03-SCHEMA-PRISMA-PROPUESTO.prisma` (con `Decimal(12,3)` / `Decimal(12,2)`, `UsuarioSucursal`, `RefreshToken`, `UnidadMedida`, `TipoComprobante`, auditoría de anulación y `colorPrimario`).
  * Validación de variables de entorno en `apps/api` (`@nestjs/config` + esquema de validación).
  * Primera migración (`prisma migrate dev --name init`) sobre PostgreSQL 18 local (`db_saas_erp`).
  * `prisma/seed.ts` idempotente: Planes (`BASIC_POS`, `PRO_ERP`), `SUPER_ADMIN` inicial, Empresa demo con módulos V1 activos, `ConfiguracionEmpresa`, 2 sucursales y usuarios de prueba (`ADMIN`, `CAJERO`).
* **Verificación:** Migración limpia, `prisma db seed` idempotente (ejecutable 2 veces sin error) y endpoint `GET /api/v1/health` verificando conexión a BD.

### Slice 0.3 — Sistema de Diseño "Familia C" y Shell Base en `apps/web`
* **Objetivo:** Implementar la base visual de Familia C antes de construir pantallas de negocio.
* **Entregables:**
  * `src/index.css` (Tailwind v4 + tokens Light/Dark + animaciones + `.custom-scrollbar` + `@media print` A4/80mm).
  * `src/lib/utils.ts` + `src/lib/theme.ts` (`applyBrandColor` para White-Label).
  * Primitivos UI en `src/components/ui/`: `Button`, `Card`, `Badge`, `Input`, `Table`, `ModalPortal` (`createPortal`), `Toast` / `AlertDialog` (cero `alert`/`confirm`).
  * `PageHeader.tsx`, `KpiCard.tsx` y `AppLayout.tsx` (sidebar flotante colapsable con auto-colapso en `/pos`, topbar `h-14`, selector de sucursal activa, toggle Light/Dark).
* **Verificación:** `pnpm --filter web build` limpio y vista previa funcional del shell en navegador (claro/oscuro + responsive).

---

## Fase 1 — Seguridad, Multi-Tenancy y Core Administrativo

### Slice 1.1 — Autenticación JWT + Refresh Token Rotativo + Contexto Multi-Tenant
* **Objetivo:** Blindar identidad, sesiones y aislamiento por `empresaId` y `sucursalId`.
* **Entregables:**
  * `AsyncLocalStorage` (`TenantContext`) + Prisma Client Extension (inyecta `empresaId` en modelos con columna `empresaId`).
  * `JwtAuthGuard` global (`@Public()`), `RolesGuard` (`getAllAndOverride`), `PermissionsGuard`, `ModuleGuard` (`@RequireModule`), `BranchGuard` (valida `X-Sucursal-Id` contra `UsuarioSucursal` o `ADMIN`) y `SuperAdminGuard`.
  * `AllExceptionsFilter` global con códigos semánticos.
  * Endpoints `/api/v1/auth/login`, `/auth/refresh` (rotación + detección de reuso), `/auth/logout`, `/auth/me`.
* **Verificación:** Tests unitarios/e2e de login, rotación/revocación de refresh token y bloqueo cross-tenant/cross-branch.

### Slice 1.2 — Frontend Auth, Guardas de Ruta y Selector de Sucursal
* **Objetivo:** Conectar la UI a la sesión real con hidratación de módulos y sucursales.
* **Entregables:**
  * Cliente HTTP (`axios` / `fetch` wrapper) con interceptor de refresh automático, inyección de `X-Sucursal-Id` y manejo limpio de errores `4xx` vs red.
  * Store Zustand de sesión (`user`, `empresa`, `configuracion`, `modulosActivos`, `sucursalesPermitidas`, `sucursalActiva`).
  * Pantalla `/login` con estética Familia C + `ProtectedRoute` por rol, permiso y módulo + aplicación de `applyBrandColor(configuracion.colorPrimario)`.
* **Verificación:** Login real, persistencia al recargar, cambio de sucursal en Topbar y cierre de sesión limpio.

### Slice 1.3 — Panel SuperAdmin (Planes, Tenants y Módulos) + Config Empresa
* **Objetivo:** Permitir administrar empresas clientes, sus módulos contratados y la configuración del tenant.
* **Entregables:**
  * Backend + UI SuperAdmin: CRUD de Planes, alta/suspensión de `Empresa` (crea sucursal matriz, config y usuario `ADMIN` inicial) y toggle de `EmpresaModulo`.
  * Backend + UI Admin del Tenant: `ConfiguracionEmpresa` (datos fiscales, ticket, IGV, límite de descuento cajero, venta rápida comodín, stock negativo, métodos de pago y selector `colorPrimario` en vivo).
* **Verificación:** Crear un tenant nuevo desde SuperAdmin, activar/desactivar un módulo y validar que `ModuleGuard` + UI respondan en tiempo real.

### Slice 1.4 — Sucursales, Usuarios Multi-Sucursal y CRM de Clientes
* **Objetivo:** Completar las entidades maestras administrativas de V1.
* **Entregables:**
  * CRUD Sucursales (respetando `Plan.maxSucursales` y soft delete).
  * CRUD Usuarios (respetando `Plan.maxUsuarios`, asignación dinámica de `UsuarioSucursal`, rol y permisos extra/denegados).
  * CRUD Clientes (`DNI`, `RUC`, `CE`, `PASAPORTE`) con búsqueda rápida y paginación server-side.
* **Verificación:** Crear cajero asignado a 2 sucursales, probar que no puede operar en una 3ra sucursal no asignada y probar búsqueda/paginación de clientes.

---

## Fase 2 — Catálogo, Inventario Multi-Sucursal y Caja

### Slice 2.1 — Categorías, Productos y Variantes (`JSONB` + `Decimal(12,3)` + R2)
* **Objetivo:** Construir el catálogo flexible omnicanal.
* **Entregables:**
  * Backend CRUD `Categoria` y `Producto` + `Variante` (SKU único por empresa, `unidadMedida`, `permiteDecimales`, `atributos` JSONB, `disponiblePos`/`disponibleWeb`, soft delete `INACTIVO`).
  * Servicio de subida de imágenes hacia **Cloudflare R2** (validación MIME + tamaño; fallback controlado en desarrollo si no hay credenciales R2 configuradas).
  * UI Familia C de Catálogo con filtros server-side, paginación y editor de variantes.
* **Verificación:** Crear producto unitario (`NIU`) y producto a granel (`KGM`, `permiteDecimales: true`), archivar/restaurar y listar paginado.

### Slice 2.2 — Inventario por Sucursal, Ajustes, Transferencias y Kardex (`MovimientoInventario`)
* **Objetivo:** Gestionar existencias por sucursal con trazabilidad completa.
* **Entregables:**
  * Consultas de inventario por sucursal (alertas de `stockMinimo`), registro de saldo inicial y ajustes (`AJUSTE_POSITIVO` / `AJUSTE_NEGATIVO`).
  * Transferencia transaccional entre sucursales de la misma empresa (`TRANSFERENCIA_SALIDA` / `TRANSFERENCIA_ENTRADA` con bloqueo `FOR UPDATE` ordenado).
  * UI de Inventario y Kardex de movimientos por variante/sucursal.
* **Verificación:** Test de transferencia concurrente verificando atomicidad y consistencia en `MovimientoInventario`.

### Slice 2.3 — Módulo de Caja (`CajaTurno`, Movimientos y Billeteo)
* **Objetivo:** Implementar el control estricto de turnos de caja y arqueo.
* **Entregables:**
  * Backend `CAJA_TURNOS`: abrir turno (`ABIERTA` única por usuario/caja en sucursal o política definida), registrar `MovimientoCaja` (`INGRESO`, `EGRESO`, `RETIRO`), calcular totales del sistema (`Decimal(12, 2)`) y cerrar turno guardando `billeteoDetalle` y `diferencia`.
  * UI de Apertura/Cierre con calculadora táctil de **billeteo** (billetes `S/ 200..10` y monedas `S/ 5..0.10`) y plantilla imprimible de **Reporte Z**.
* **Verificación:** Abrir caja, registrar ingreso/retiro, cerrar con billeteo y validar cálculo exacto de diferencia.

---

## Fase 3 — Motor POS Online/Offline, Pagos Mixtos e Impresión 80mm

### Slice 3.1 — Motor Transaccional de Ventas Online (`POST /ventas` + Anulación)
* **Objetivo:** Garantizar ventas concurrentes seguras con cálculo 100% en servidor.
* **Entregables:**
  * `POST /ventas`: valida `CajaTurno` `ABIERTA`, lee `ConfiguracionEmpresa`, bloquea filas de `Inventario` (`SELECT ... FOR UPDATE` ordenado por `varianteId`), verifica precios en BD, valida tope de descuento por rol, permite/restringe `esComodin` y stock negativo, registra `Venta` + `DetalleVenta` + `PagoVenta` (pagos mixtos) + `MovimientoInventario`.
  * `POST /ventas/:id/anular`: auditoría (`motivoAnulacion`, `anuladaPorId`, `anuladaAt`) + reversión de stock (`ANULACION_VENTA`).
  * `GET /ventas` paginado + detalle de comprobante.
* **Verificación:** Tests de concurrencia (dos ventas simultáneas por el último stock), validación de manipulación de precios desde cliente y pagos mixtos.

### Slice 3.2 — UI Terminal POS Táctil, Carrito, Comodín y Ticket 80mm
* **Objetivo:** Experiencia rápida y confiable en mostrador.
* **Entregables:**
  * Vista `/pos` en modo foco (sidebar auto-colapsable): buscador por nombre/SKU/código de barras, vista Grid / Lista Compacta.
  * Clic directo para 1 variante, `VariantModal` para múltiples variantes, soporte de cantidad entera (1 clic) o decimal cuando `permiteDecimales === true`, modal de Venta Rápida (`esComodin`), descuentos (`S/` o `%` con validación de tope), CRM Express de clientes.
  * `PaymentModal` táctil (`+10`, `+20`, `+50`, `+100`, `+200`, `Exacto`, teclado numérico, cálculo de vuelto y **pagos mixtos**).
  * Componente de impresión térmica **80mm** (`@media print` aislado, escape seguro de texto, sin pestañas externas).
* **Verificación:** Flujo completo de venta mixta, comodín, producto decimal, impresión de ticket 80mm y validación de caja cerrada bloqueando el cobro.

### Slice 3.3 — Offline-First PWA (`idb` particionado + `POST /ventas/sync` Idempotente)
* **Objetivo:** Permitir continuidad operativa sin internet sin duplicar ventas ni perder cobros.
* **Entregables:**
  * Backend `POST /ventas/sync`: procesamiento por lote idempotente usando `(empresaId, clientUuid)`, respetando `fechaEmisionLocal` y marcando sobreventas como `COMPLETADO_CON_ALERTAS`.
  * Frontend `vite-plugin-pwa` (Workbox) + wrapper `idb` particionado por `empresaId:sucursalId` (catálogo local, config básica, cola `offline-sales` con descuento visual local).
  * Regla estricta de encolado: **solo** ante `!error.response` o `502/503/504` (nunca ante `4xx`).
  * Bloqueo de cierre de caja mientras `offlineSalesCount > 0`, con botón directo de sincronización y badge de alertas post-sync.
* **Verificación:** Simulación offline en navegador/tests: vender sin red, recargar PWA, bloquear cierre de caja, recuperar red, sincronizar, reenviar el mismo `clientUuid` verificando idempotencia y probar sobreventa (`COMPLETADO_CON_ALERTAS`).

---

## Fase 4 — Reportes V1, Endurecimiento E2E y Despliegue Coolify

### Slice 4.1 — Dashboard y Reportes Core (`REPORTES_CORE`)
* **Objetivo:** Dar visibilidad ejecutiva y operativa al dueño/supervisor.
* **Entregables:**
  * Endpoints optimizados (agregaciones SQL/Prisma por sucursal y rango de fechas): ventas del día/mes, ticket promedio, desglose por `MetodoPago`, top productos, alertas de stock crítico y ventas `COMPLETADO_CON_ALERTAS`.
  * Dashboard Familia C con `<KpiCard />` (barra de acento 3px), historial paginado de ventas con anulación/reimpresión 80mm y vista de Reporte Z.
  * Acceso rápido en `/pos` a **"Ventas del turno"** para consulta y reimpresión inmediata de tickets 80mm por el cajero.
* **Verificación:** Validación de cálculos contra BD y prueba de rendimiento con datos de prueba paginados.

### Slice 4.2 — Pulido UX "Modo Rápido MYPE", Consolidado Multi-Sucursal y Dashboard Operativo
* **Objetivo:** Agilizar la operación diaria MYPE e incorporar vista consolidada multi-sucursal y tablero operativo por rol sin comprometer la trazabilidad del core ERP (`Kardex`, `CajaTurno`).
* **Entregables:**
  * **Categoría inline y Stock Inicial opcional:** creación rápida de categoría dentro de `ProductoFormModal` y campo opcional de stock inicial por variante al crear producto (generando `SALDO_INICIAL` en Kardex).
  * **Chips de motivo rápido en Ajustes:** botones táctiles de 1 clic (`Reposición`, `Conteo físico`, `Merma / Vencido`, `Uso interno`).
  * **Inventario Consolidado Multi-Sucursal:** pestaña **Todas las Sucursales** con stock total, desglose por tienda y modal matriz auditable vía Kardex (`POST /inventario/ajuste-matriz`).
  * **Dashboard Operativo (`/`):** resumen del día adaptado por rol (`ADMIN`/`SUPERVISOR`, `CAJERO`, `ALMACENERO`, `SUPER_ADMIN`) con KPIs en vivo y accesos rápidos.
* **Verificación:** Validación de cálculos consolidados, matriz auditable en Kardex, builds limpios y tests E2E.

### Slice 4.3 — Suite Crítica E2E, Dockerfiles y CI/CD GHCR para Coolify
* **Objetivo:** Certificar V1 lista para producción en VPS.
* **Entregables:**
  * Suite de tests de integración/E2E cubriendo: aislamiento multi-tenant, multi-sucursal, concurrencia de inventario, idempotencia offline y cuadre de caja.
  * `Dockerfile` multi-stage para `apps/api` (`node:22-slim` + entrypoint con `prisma migrate deploy`) y `apps/web` (Nginx estático SPA/PWA).
  * `.github/workflows/deploy.yml` para build y push a GHCR sin saturar CPU del VPS.
* **Verificación:** Suite completa en verde y `docker build` exitoso para `api` y `web`.

---

## Roadmap Post-V1 (Sin refactorizar el Core)
* **UX Progresiva & Catálogo Ágil (Post-piloto MYPE):**
  * **Switch "Vista Simplificada / Vista ERP Completa"** en `ConfiguracionEmpresa` (ej. `interfazSimplificada`), manteniendo intacto el core auditable (`Kardex`, `CajaTurno`, `Decimal`) mientras oculta pestañas o formularios avanzados para bodegas/tiendas pequeñas.
  * **Importación masiva Excel/CSV**, autocompletado por **Catálogo Maestro EAN-13** y **escaneo por cámara** (iPad/móvil) + alta rápida desde POS al escanear un código desconocido.
* **Fase V2 (`COMPRAS_KARDEX`):** Proveedores, órdenes/facturas de compra, actualización de costo promedio ponderado y reporte de margen/utilidad real.
* **Fase V3 (`FINANZAS_MYPE`):** Ventas al crédito (CxC), pagos a proveedores (CxP), gastos operativos y flujo de caja neto.
* **Fase V4 (`FACTURACION_ELECTRONICA` & `TIENDA_WEB`):** Series/correlativos + PSE/OSE SUNAT y catálogo web público sobre el mismo stock.
