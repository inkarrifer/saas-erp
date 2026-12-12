# Reglas del Proyecto — SaaS ERP Modular (MYPE)

Este repositorio implementa un SaaS ERP modular multi-tenant bajo monorepo **`pnpm`** (`apps/api`, `apps/web`, `packages/shared`).

---

## 1. Reglas de Arquitectura, Seguridad y Datos (Backend `apps/api` + `packages/shared`)

* **Aislamiento Multi-Tenant estricto:** Toda entidad de negocio lleva `empresaId` (extraído exclusivamente del JWT verificado mediante `AsyncLocalStorage` + extensión de Prisma). Nunca confiar en `empresaId`, `sucursalId` o `clienteId` sin validar pertenencia al tenant.
* **Autorización Multi-Sucursal:** Validar `X-Sucursal-Id` (o parámetro de sucursal) contra `UsuarioSucursal` y `empresaId` (el rol `ADMIN` tiene acceso a todas las sucursales activas de su empresa).
* **Guards globales y metadatos:** `JwtAuthGuard` global (`@Public()` explícito solo en `/auth/*` y `/health`), `RolesGuard` con `reflector.getAllAndOverride([handler, class])`, `PermissionsGuard`, `ModuleGuard` (`@RequireModule(...)`) y `SuperAdminGuard` separado.
* **Validación y Errores:** `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` global + `AllExceptionsFilter` con códigos semánticos. Contratos compartidos en `packages/shared`.
* **Cálculo en servidor y precisión:**
  * Cantidades en `Decimal(12, 3)` (`unidadMedida` + `permiteDecimales`); dinero en `Decimal(12, 2)`. Nunca usar floats nativos de JS para totales, descuentos, IGV o arqueos; usar `Prisma.Decimal` / `decimal.js`.
  * Nunca aceptar `precioUnitario` ni `totalVenta` del frontend para ítems de catálogo; recalcular todo desde BD y `ConfiguracionEmpresa`.
* **Concurrencia e Idempotencia:**
  * Bloqueo pesimista (`SELECT ... FOR UPDATE`) sobre `Inventario` ordenando `varianteId` ascendentemente para evitar deadlocks.
  * `POST /ventas/sync` idempotente por `(empresaId, clientUuid)`, preservando `fechaEmisionLocal` y marcando sobreventas offline como `COMPLETADO_CON_ALERTAS`.
* **Base de datos:** Usar exclusivamente `prisma migrate` (prohibido `synchronize: true` o `db push` en producción). Mantener compatibilidad PostgreSQL 15/16/18.
* **Soft Delete y Storage:** Archivar (`INACTIVO`) en lugar de borrar registros con historial; archivos en Cloudflare R2 validando MIME y tamaño; escapar HTML en impresiones/exportaciones.

---

## 2. Reglas Visuales "Familia C" (Obligatorio en UI `apps/web`)

* **Tailwind CSS v4** (`@tailwindcss/vite`) + primitivos en `src/components/ui/*` (`Card`, `Button`, `Badge`, `Input`, `Table`). No crear archivos `.css` por página.
* **Pantallas con `<PageHeader />`:** Toda vista dentro del layout principal inicia con `<PageHeader />` (`variant`: `primary` | `indigo` | `teal` | `purple` | `emerald`).
* **Superficies y Fondos (Light / Dark):**
  * Canvas base: `bg-slate-50 dark:bg-[#090e1a]`.
  * Cards / Modales / Dropdowns: `bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-xl shadow-sm`.
  * Sidebar flotante (`m-4 mr-0 rounded-2xl` con degradado oscuro corporativo) y Topbar compacta `h-14` (`backdrop-blur-sm`). En `/pos`, auto-colapsar sidebar para modo foco operativo.
* **Tarjetas KPI:** Barra superior de 3px (`absolute top-0 left-0 right-0 h-[3px]`), etiqueta uppercase `text-xs font-semibold tracking-wider`, métrica `text-3xl font-extrabold` e ícono en caja `p-3 rounded-xl`.
* **Modales y Diálogos:** Usar `createPortal(..., document.body)` con backdrop `bg-black/60 backdrop-blur-sm z-[70]` y contenedor `max-h-[90vh] overflow-y-auto rounded-2xl animate-scale-in`. Prohibido `alert()` / `confirm()` nativos.
* **Scrollbars y White-Label:** Aplicar `.custom-scrollbar` en contenedores con overflow. Soportar color de marca por empresa vía `applyBrandColor(hex)`.
* **Impresión dual (`@media print`):** Mantener reglas de impresión A4 para reportes/Reporte Z separadas de la plantilla aislada para bobina térmica de **80mm** (sin márgenes A4 de 12mm).

---

## 3. Disciplina de Trabajo por Slices

* Avanzar **1 slice por sesión** según [docs/04-PLAN-FASES-Y-SLICES.md](./docs/04-PLAN-FASES-Y-SLICES.md).
* Cada slice termina con verificación explícita (compilación TypeScript, tests relevantes y revisión de criterios) antes de iniciar el siguiente.
