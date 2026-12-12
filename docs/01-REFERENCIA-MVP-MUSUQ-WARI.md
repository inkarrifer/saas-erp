# 01. Referencia Funcional del MVP (`pos-musuqwari`) y Lecciones Aprendidas

Este documento consolida **lo mejor de la experiencia de negocio y UX** validada en el prototipo anterior (`pos-musuqwari`), junto con los **errores arquitectónicos y de seguridad detectados** en su auditoría para evitar repetirlos en el nuevo SaaS.

---

## Parte A: Qué SÍ rescatamos del MVP (Reglas de Negocio y UX Validadas)

### 1. Catálogo Flexible con Variantes JSONB y Omnicanalidad
* **Jerarquía:** `Categoría` -> `Producto` -> `Variante` (SKU único por empresa).
* **Atributos Dinámicos (`JSONB`):** Permite adaptar el sistema a cualquier rubro MYPE (artesanía, ropa, bodega, ferretería) sin cambiar tablas: talla, color, diseño/motivo, material, presentación.
* **Banderas por canal:** `disponible_pos` y `disponible_web` en producto para preparar la publicación en catálogo/e-commerce sin duplicar inventario.
* **Baja lógica (Soft Delete):** Los productos y categorías archivados pasan a estado `inactivo` (estilo papelera) para no romper el historial ni los reportes de ventas históricas.

### 2. Flujo Operativo del Punto de Venta (POS)
* **Grid / Lista Compacta:** Alternancia rápida entre vista cuadrícula con foto y vista compacta para pantallas pequeñas o lectura rápida.
* **Selección inteligente de variantes:**
  * Si un producto tiene **1 sola variante**, se agrega directo al carrito con 1 clic.
  * Si tiene **múltiples variantes**, abre selector rápido (`VariantModal`) mostrando atributos, SKU, precio y stock de la sucursal activa (marcando "Stock Crítico" si `<= 0`).
* **Unidad de medida y cantidades (`Decimal(12, 3)`):** Cada variante define `unidadMedida` (`NIU`, `KGM`, `GRM`, `LTR`, `MTR`, `BX`, `ZZ`) y `permiteDecimales` (`false` por defecto). Para artículos por unidad funciona como entero (`+1`, sin decimales visuales), y para abarrotes/ferretería a granel permite `0.5 kg` o `1.25 m` descontando stock real y alimentando el Kardex.
* **Venta Rápida (Comodín):** Permite facturar ítems libres o eventuales no inventariados (`es_comodin: true`, `descripcion_comodin`, `precio_unitario`) sin descontar stock físico. Debe respetar la política configurable `permitirVentaRapidaComodin`.
* **Descuentos dinámicos con tope por rol:** Soporte de descuento fijo (`S/`) o porcentual (`%`), limitado por configuración de empresa (ej. máximo 60% para cajeros o requerir autorización).
* **CRM Express en pantalla de cobro:** Búsqueda rápida de cliente por documento (`DNI`, `RUC`, `CE`, `PASAPORTE`) o nombre, opción "Público General" y modal de creación rápida sin perder el carrito actual.

### 3. Consola de Pago Táctil (`PaymentModal`)
* **Atajos de denominación monetaria (Soles):** Botones `+10`, `+20`, `+50`, `+100`, `+200` y `Exacto`, más teclado numérico táctil (`1-9`, `0`, `00`, `⌫`).
* **Cálculo automático de vuelto:** `max(0, montoRecibido - total)` en tiempo real; bloquea confirmar si en efectivo el monto recibido es menor al total.
* *Mejora para el nuevo SaaS:* Evolucionar de método único a **pagos mixtos** (ej. S/ 50 en Efectivo + S/ 30 en Yape en una misma venta).

### 4. Impresión Térmica 80mm (Ticket de Venta y Reporte Z)
* Plantilla monoespaciada lista para bobina térmica de **80mm** usando `@media print` (aislando el contenedor imprimible sin abrir pestañas externas).
* **Ticket de venta incluye:** Nombre comercial, RUC, dirección, fecha/hora, cliente (o Público General), detalle `cantidad x nombre (SKU)` + precio unitario + subtotal, descuentos, total, método de pago y mensaje de pie configurable.
* **Reporte Z (Cierre de turno) incluye:** Identificador de turno, cajero, apertura/cierre, fondo inicial, desglose por método de pago, saldo esperado vs. efectivo declarado, diferencia, observaciones y líneas de firma (`Firma Cajero` / `Firma Supervisor`).

### 5. Cuadre de Caja, Billeteo y Regla Offline
* **Bloqueo operativo:** Un cajero no puede cobrar si no tiene un turno de caja `ABIERTA` en su sucursal.
* **Conteo de denominaciones (Billeteo):** Calculadora integrada con billetes (`S/ 200, 100, 50, 20, 10`) y monedas (`S/ 5, 2, 1, 0.50`, recomendable añadir `0.20` y `0.10`) que autocompleta el efectivo físico declarado y muestra la diferencia en vivo.
* **Bloqueo de cierre con pendientes offline:** Regla de oro validada en el MVP: **no permitir cerrar turno si hay ventas offline sin sincronizar** en IndexedDB (`offlineSalesCount > 0`), mostrando alerta visible y botón directo de sincronización.

### 6. Estrategia Offline-First (PWA + IndexedDB)
* **Service Worker (`vite-plugin-pwa` / Workbox):** Cachea el shell de la app (HTML, JS, CSS, íconos) para arranque instantáneo sin internet.
* **Réplica local en IndexedDB (`idb`):** Almacenar catálogo activo local (`products`), configuración básica de empresa y cola transaccional (`offline-sales`), descontando visualmente el stock local mientras dura la contingencia.
* **Alertas de sobreventa tras sincronización:** Al volver la red, si una venta offline deja un stock negativo, **no rechazar** la venta física ya cobrada; registrarla marcando estado `COMPLETADO_CON_ALERTAS` para auditoría de inventario.

### 7. Identidad Visual (Adopción del Sistema de Diseño "Familia C")
* El proyecto adopta la línea visual **Familia C (SaaS Premium)** con **Tailwind CSS v4** (`bg-slate-50` / `dark:bg-[#090e1a]`, cards `bg-white` / `dark:bg-[#111827]`, sidebar flotante redondeada con degradado oscuro, `<PageHeader />`, KPI cards con barra superior de 3px, modales vía `createPortal`).
* **White-Label por empresa:** `ConfiguracionEmpresa.colorPrimario` permite aplicar el color de marca de cada cliente dinámicamente mediante `applyBrandColor(hex)`.
* **Adaptación POS:** Modo terminal de foco en `/pos` (sidebar auto-colapsable) y regla `@media print` aislada para tickets térmicos de **80mm** (sin los márgenes A4 de reportes).

---

## Parte B: Anti-Patrones del MVP Prohibidos en el Nuevo SaaS

La auditoría técnica de `pos-musuqwari` reveló 12 fallos críticos que **quedan explícitamente prohibidos** desde el primer commit del nuevo proyecto:

1. **Aislamiento Multi-Tenant y Multi-Sucursal ausente:** Toda entidad operativa debe pertenecer a una `empresa_id` (y validarse en extensión de Prisma y JWT). Nunca confiar en un `sucursal_id` (header `X-Sucursal-Id` o payload) o `cliente_id` sin validar que pertenezca al tenant autenticado y que el usuario tenga acceso en `UsuarioSucursal` (o sea `ADMIN`).
2. **RBAC roto por metadatos de clase:** El Guard de roles/permisos debe leer `reflector.getAllAndOverride([context.getHandler(), context.getClass()])`. Ningún controlador operativo (inventarios, sucursales, archivos, detalle-ventas) puede quedar sin `@UseGuards`.
3. **Ausencia de `ValidationPipe` global:** Configurar `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` desde el arranque de `main.ts` y mantener los DTOs completos y sincronizados.
4. **Confiar en precios del frontend:** El backend nunca debe aceptar `precio_unitario` ni `total_venta` a ciegas para ítems de catálogo; debe consultar el precio vigente en BD (salvo comodines permitidos por rol/regla) y recalcular subtotales y descuentos en servidor.
5. **Políticas de `Configuracion` ignoradas:** Las reglas configuradas por empresa (límite de descuento, stock negativo, venta rápida, IGV) deben leerse desde BD/caché dentro del motor de ventas, no de variables estáticas desconectadas.
6. **Bug de detección offline (`error.isAxiosError`):** En Axios, *cualquier* error HTTP (400, 401, 403, 404, 422) tiene `isAxiosError === true`. **Solo** deben ir a cola offline errores sin `error.response` (fallo de red/timeout) o errores de gateway (`502/503/504`). Los `4xx` deben mostrarse como error al cajero y **nunca** guardarse en IndexedDB.
7. **Sincronización offline sin idempotencia ni fecha real:** Cada venta offline debe generar un `clientUuid` en el navegador (índice único `(empresaId, clientUuid)`) para que reintentos nunca dupliquen ventas ni doble-descuenten stock, y debe preservar `fechaEmisionLocal`.
8. **Cuadre de caja por rango de fechas ambiguo:** Cada venta debe tener FK explícita a `cajaTurnoId`, y `cerrarCaja` debe filtrar por `empresaId`, `sucursalId` y turno abierto, e imprimir el Reporte Z **después** de confirmar el cierre en el servidor.
9. **Falta de locking y constraint único en inventario:** `Inventario` debe tener `@@unique([varianteId, sucursalId])` y las ventas/ajustes concurrentes deben usar transacciones con bloqueo de fila (`SELECT ... FOR UPDATE` o decremento condicional atómico).
10. **Soft Delete inconsistente y carga sin paginar:** Los endpoints `DELETE` deben archivar (`estado = INACTIVO`) en lugar de borrar registros vinculados a ventas; `GET /ventas` y `GET /productos` deben paginar y filtrar en servidor (nunca traer todo el historial al navegador).
11. **`synchronize: true` y secretos hardcodeados:** Usar estrictamente `prisma migrate` y `@nestjs/config` con validación de variables de entorno.
12. **Inyección HTML en exportaciones / Uploads inseguros:** Escapar datos al generar HTML imprimible, validar MIME/tamaño en subidas y almacenar archivos en Cloudflare R2 (nunca en disco local sin control).
