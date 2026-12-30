# CAMBIOS_SISTEMA_2 — Registro de cambios (continuación)

## 2026-12-21 — Paso 2: enrutado Mantenimiento rápido vs completo (diagnóstico + corrección quirúrgica)

### 1. Diagnóstico (causa raíz)

Se verificó la cadena completa con evidencia de código. El enrutado de entradas ya estaba correcto:

- **Botón "Asignación Mantenimiento Rápido"** (`VehiculosPage.tsx:598`) llama `abrirAsignarDesdeCabecera("Mantenimiento rápido")` (`VehiculosPage.tsx:370-374`), que abre **`AsignarMantenimientoModal`** (asigna la tarea a un piloto); NO abre `MantenimientoModal`.
- **`AsignarMantenimientoModal.tsx`**: preselecciona `"Mantenimiento rápido"` cuando `tipoInicial` es rápido (`AsignarMantenimientoModal.tsx:100-108`) y envía `tipo` literal en `POST /api/vehiculos/asignaciones-mantenimiento` (`handleSubmit`, `AsignarMantenimientoModal.tsx:137-143`). El backend (`VehiculoService.AsignarMantenimientoAsync`, `VehiculoService.cs:550`) guarda `tipo_servicio` tal cual (`dto.Tipo.Trim()`), sin normalización.
- **`VehiculosPage.tsx`**: `esMantenimientoRapido` (`VehiculosPage.tsx:65-76`) normaliza (NFD sin tildes, minúsculas, trim, `\s+`→espacio) y usa `.includes("rapido")`. `registrarDesdeAsignacion` (`:376-393`), `verMantenimientoAsignacion` (`:415-440`), `abrirHojaMantenimiento` (`:477-489`) y `onEditar` del Historial (`:702-713`) abren `MantenimientoRapidoModal` si es rápido y `MantenimientoModal` en caso contrario.
- **`AceptarAsignacionModal.tsx`**: `esAsignacionRapida` (`:28-33`) y `registrar()` (`:108-112`) canonizan el tipo a `"Mantenimiento rápido"` antes de llamar `onRegistrarMantenimiento`.
- **`App.tsx` (Inicio/Avisos/campana)**: `requestOpenDraft("vehiculos", \`asignacion.${id}\`)` (`App.tsx:969`) → `handleOpenDraft` (`VehiculosPage.tsx:164-170`) → `AceptarAsignacionModal`.

**Brecha real restante (por eso aún podía aparecer la hoja completa):** `MantenimientoModal.tsx` seguía ofreciendo `"Mantenimiento rápido"` como tipo seleccionable (opción de respaldo + catálogo sin filtrar), y su detección `esRapido` era sensible a tildes (`form.tipo.trim().toLowerCase() === "mantenimiento rápido"`). Esto permitía que la hoja completa manejara el tipo rápido, contrariando la regla "`MantenimientoModal` exclusivo para Preventivo/Correctivo".

### 2. Corrección aplicada (`src/app/pages/Vehiculos/components/MantenimientoModal.tsx`)

- Nuevo helper normalizado `esTipoRapido` (`:140-147`): `normalize("NFD")` + quitar tildes + `trim().toLowerCase()` + `includes("rapido")`.
- El catálogo de tipos se filtra para excluir cualquier tipo rápido (`:237`).
- Se eliminó la opción de respaldo `<option value="Mantenimiento rápido">` del selector de tipo.
- `esRapido` ahora usa `esTipoRapido(form.tipo)` (`:313`), robusto ante tildes/mayúsculas.

Resultado: `MantenimientoModal` ya no puede crear/editar mantenimientos de tipo rápido; queda exclusivamente para Preventivo/Correctivo. El resto del enrutado (`VehiculosPage`, `AsignarMantenimientoModal`, `AceptarAsignacionModal`) no requirió cambios porque ya estaba correcto.

### 3. Verificación

- `npm run typecheck` → OK (0 errores).
- `npm run build` → OK.
- `npm run test` → **63/63**.
- Sin cambios de backend en este paso (no se ejecutó `dotnet build`).
- Archivos modificados en UTF-8 sin BOM: `src/app/pages/Vehiculos/components/MantenimientoModal.tsx`, `MAPA_SISTEMA.md` (línea de flujo de notificación actualizada).

## 2026-12-21 — Correcciones quirúrgicas (costo, Ver hoja, Inicio, validación unificada)

### Punto 1 — Campo `Costo` obligatorio en `MantenimientoRapidoModal.tsx`
- Causa raíz: el modal rápido mantenía el `costo` solo en estado interno (enviaba `Number(costo) || 0`), sin campo visible ni validación, por lo que el detalle de la tarea mostraba `Q 0.00` aunque el registro tuviera costo.
- Cambios: campo numérico `Costo (Q) *` (`min="0"`, `step="0.01"`, `inputMode="decimal"`) con error inline y borde rojo; validación en `handleSubmit` (`MantenimientoRapidoModal.tsx:90-96`): vacío → `"El costo es obligatorio."`, `<0` o no numérico → `"Indica un costo válido (0 o mayor)."`; payload `costo: costoNum` (`:113`). El valor se prellena del mantenimiento al editar y queda en `0` por defecto (gratis).

### Punto 2 — Botón `Ver hoja` que mostraba "No se encontró la hoja de mantenimiento vinculada."
- Causa raíz: `verMantenimientoAsignacion` (`VehiculosPage.tsx:415`) cargaba la lista con `cargarMantenimientos(vehiculoId, true)`. En el backend `GetMantenimientosAsync` (`VehiculoService.cs:499`) el parámetro es un filtro invertido: `true → m.eliminado_en IS NOT NULL` (solo eliminados) y `false → IS NULL` (activos). Por eso un mantenimiento recién creado (activo) nunca hacía match.
- Cambio: ahora carga primero activos (`false`) y, si no encuentra, reintenta incluyendo eliminados (`VehiculosPage.tsx:421-426`) antes de mostrar el error. El enrutado a `MantenimientoRapidoModal` (rápido) vs `MantenimientoModal` (Preventivo/Correctivo) se conserva (`:427-436`).

### Punto 3 — Ocultar `Ir a Vehículos` en Inicio cuando está `Realizado`
- Causa raíz: la tarjeta de "Asignaciones vigentes" mostraba el botón rojo `Ir a Vehículos` sin distinguir el estado.
- Cambio: en `App.tsx:965-984`, cuando `tarea.estado === "Realizado"` se oculta el botón y se muestra el badge verde `Mantenimiento registrado` (mismo estilo que `Servicio registrado` de Emergencias).

### Punto 4 — Validación unificada (mensaje animado + autoscroll) en `MantenimientoModal.tsx`
- Causa raíz: `MantenimientoModal` mostraba errores de campos obligatorios solo como texto abajo (`showError`) sin resaltar el campo ni desplazarse a él.
- Cambio: nuevo estado `fieldErrors` + `clearFieldError` (`:197`, `:279-280`); `handleSubmit` colecciona errores por campo, muestra resumen `"Completa los campos obligatorios marcados."` y llama `focusFirstInvalidFieldSoon()` (`:347-350`), que hace `scrollIntoView` + `focus()` + shake al primer `[aria-invalid="true"]`. Se pasó `error`/`aria-invalid` a fecha (`:546`), unidad (`:524-535`), kilometraje (`:586`), km próximo (`:600`), tipo de aceite (`:616`) y descripción (`:774-777`); `TextAreaField` ahora soporta `error` con borde rojo, shake e inline.

### Verificación
- `npm run typecheck` → OK (0 errores).
- `npm run build` → OK.
- `npm run test` → **63/63**.
- Sin cambios de backend (no aplica `dotnet build`).
- Archivos modificados en UTF-8 sin BOM: `MantenimientoRapidoModal.tsx`, `VehiculosPage.tsx`, `App.tsx`, `MantenimientoModal.tsx`.

## 2026-12-22 — Impresión rápida, detalle compacto, finalización sin permisos especiales y Finanzas legibles

### Punto 1 — Impresión separada para Mantenimiento rápido
- `AsignacionPrintSheet.tsx`: rama rápida que conserva la sección de tarea asignada e imprime un registro compacto solo cuando la asignación está `Realizado` (fecha, kilometraje condicional, costo, descripción y piloto que registró), sin la plantilla extensa.
- `MantenimientoPrintSheet.tsx` y `MantenimientoPrintModal.tsx`: soporte de `asignacion` opcional y rama rápida con `1) Tarea asignada` (si existe asignación) y `2) Registro rápido realizado`; Preventivo/Correctivo mantienen la hoja extensa.
- `VehiculosPage.tsx`: al imprimir un mantenimiento rápido resuelve la asignación vinculada mediante `getAsignaciones()` y `mantenimientoId`.

### Punto 2 — Detalle de Mantenimiento rápido en modal
- Nuevo `DetalleMantenimientoRapidoModal.tsx`: `Modal` centrado compacto con título, badge de estado, tipo, fecha, costo, kilometraje condicional, piloto que registró, descripción y acciones `Imprimir`, `Finalizar` (si `En proceso`), `Editar` y `Eliminar` según corresponda.
- `MantenimientoTab.tsx`: las filas rápidas abren el modal compacto; Preventivo/Correctivo conservan el `Drawer` extenso. Se limpió el estado al eliminar, reactivar, editar, imprimir y finalizar.

### Punto 3 — Finalizar mantenimiento y liberar unidad sin permisos especiales
- Backend: nuevo `POST /api/vehiculos/mantenimientos/{id}/finalizar` (`VehiculosController.FinalizarMantenimiento`) y `VehiculoService.FinalizarMantenimientoAsync`; marca `Finalizado`, completa `fecha_retorno` si falta, recalcula el estado operativo y devuelve el vehículo actualizado. El endpoint queda bajo autenticación sin `HttpRequirePermission` especial.
- Backend: `RecalcularEstadoOperativoAsync` y la validación de bloqueo en `ChangeEstadoOperativoAsync` ignoran mantenimientos eliminados (`eliminado_en IS NULL`). Se retiró `[HttpRequirePermission("vehiculos.estado-operativo")]` de `PATCH /api/vehiculos/{id}/estado-operativo`.
- Frontend: `VehiculosPage.tsx` conecta `onFinalizar` con `finalizarMantenimiento`, actualiza el detalle y recarga listado/stats; `MantenimientoTab.tsx` y `VehiculoDrawer.tsx` muestran `Finalizar` en mantenimientos `En proceso` no eliminados. `VehiculoDrawer.tsx` ya no oculta los botones de estado operativo según permisos especiales y no se bloquea por mantenimientos eliminados.
- `vehiculosService.ts`: agregado `finalizarMantenimiento(id)`.

### Punto 4 — Origen y referencias legibles en Finanzas
- `FinanzasPage.tsx`: helpers `origenLegible`, `referenciaLegible`, `referenciaOrigenLegible` y `contextoMantenimiento`; traducen `MANTENIMIENTO` → `Mantenimiento`, `DONACIONES` → `Donación`, etc., y forman referencias como `Mantenimiento #7 · Unidad 240` conservando el ID interno visible y como tooltip.
- Formato aplicado en columnas de tabla, panel lateral de detalle, exportación/impresión de listado y detalle de impresión.
- `drawer.tsx`: nueva prop opcional `titleClassName`; `FinanzasPage.tsx` usa `size="lg"` y `whitespace-normal break-words` en el título para evitar truncar `Detalle de Transacción`.

### Verificación
- `npm run typecheck` → OK.
- `npm run build` → OK.
- `npm run test` → **63/63**.
- `dotnet build Backend_Sub33/Backend_Sub33/Backend_Sub33.csproj --nologo -p:CustomAfterMicrosoftCommonTargets= -p:CustomBeforeMicrosoftCommonTargets= -p:CustomAfterMicrosoftCommonCrossTargetingTargets= -p:CustomBeforeMicrosoftCommonCrossTargetingTargets=` → OK, 0 errores. (El primer intento falló por los targets de la extensión C# Dev Kit; se evadió el import con esas propiedades de MSBuild.)
- Archivos de la tarea en UTF-8 sin BOM; sin `git commit` ni `git push`.

## 2026-12-23 — Fase 1: corrección quirúrgica de seguridad (A-01, A-02, A-03, A-04, M-07)

### Alcance
Se aplicaron los 5 puntos de `AUDITORIA_SISTEMA.md`. **No** se modificó la base de datos, ni el flujo de `finalizar`/`estado-operativo` de Vehículos (A-05 se conserva habilitado para operadores según regla de negocio).

### Punto 1 — A-01 (`ConfiguracionController.cs`)
- Se retiró `roles` de la whitelist genérica de catálogos (ya no existe la entrada `["roles"]` en `Catalogos`).
- Se exigió `[HttpRequireRole("Admin")]` en las mutaciones genéricas:
  - `POST catalogos/{tipo}` (`:546-547`)
  - `PUT catalogos/{tipo}/{id:int}` (`:596-597`)
  - `DELETE catalogos/{tipo}/{id:int}` (`:650-651`)
- La lectura `GET catalogos/{tipo}` se mantiene bajo autenticación para no romper los catálogos que consumen los formularios operativos.

### Punto 2 — A-02 (`RolesController.cs`, `RolService.cs`)
- `RolesController` quedó protegido a nivel de clase con `[HttpRequireRole("Admin")]` (`:12`), cubriendo GET/POST/PUT/DELETE.
- `RolService.UpdateAsync` impide renombrar el rol base (`:92-94`); `DeleteAsync` impide eliminarlo (`:133-135`). Helper `EsRolBase` (`:162-164`) considera equivalentes `Admin` y `Administrador`.

### Punto 3 — M-07 (`CatalogosController.cs`)
- `[HttpRequireRole("Admin")]` en `POST rangos` (`:34`), `PUT rangos/{id}` (`:51`) y `DELETE rangos/{id}` (`:68`). Las lecturas (`GET rangos`, `GET rangos/select`) quedan bajo autenticación.

### Punto 4 — A-03 (`FinanzasController.cs`, `FinanzasService.cs`)
- Los endpoints automáticos exigen permiso: `POST /auto/gasto-mantenimiento` admite Admin, `finanzas.crear` o `vehiculos.mantenimientos.crear` (`FinanzasController.cs:101-106`); `POST /auto/ingreso-donacion` admite Admin, `finanzas.crear` o `donaciones.registrar` (`:127-132`). Así no se rompe el registro automático desde `MantenimientoModal`.
- `FinanzasService` valida que el origen exista y no esté eliminado antes de crear la transacción: `ValidarOrigenActivoAsync` (`:433-453`) se invoca en `CrearGastoDesdeMantenimientoAsync` (`:402-406`) y en `CrearIngresoDesdeDonacionAsync` (`:420-424`). Los nombres de tabla/columna son constantes internas (sin interpolación de entrada del cliente).

### Punto 5 — A-04 (permisos `*.ver` en GET señalados)
Se verificó contra `init.sql` (`usuario_permisos` y catálogo `permisos`) que los roles/usuarios que usan cada módulo sí tienen asignado el permiso `*.ver` correspondiente antes de aplicarlo:
- **Vehículos** `vehiculos.ver`: `GetVehiculos` (`:22`), `GetResumen` (`:47`), `GetAlertas` (`:52`), `GetVehiculo` (`:68`), `GetMantenimientos` (`:131`), `GetAsignaciones` (`:137`) y `GetAsignacion` (`:142`).
- **Inventario** `inventario.ver`: `GetItems` (`:24`), `GetItem` (`:53`), `GetMovimientos` (`:111`), `GetTiposMovimiento` (`:134`), `GetEquipoUnidades` (`:161`), `GetResumen` (`:188`) y `GetServicioInsumos` (`:195`).
- **Donaciones** `donaciones.ver`: `GetDonaciones` (`:23`) y `GetDonacion` (`:54`).
- **Libro de donaciones** `donaciones.ver`: `GetLibro` (`DonacionLibroController.cs:22`).
- **Emergencias** `emergencias.ver`: `Listar` (`:82`), `ObtenerPorId` (`:116`) y `ObtenerSiguienteIncidente` (`:239`).

**Personal se omitió de A-04** porque el permiso `personal.ver` no existe en el catálogo `permisos` (solo hay `personal.crear/editar/cambiar-estado/acceso-sistema/eliminar`); la visibilidad del módulo Personal en el frontend depende de "cualquier permiso del módulo" y no de un `*.ver`. Aplicar `[HttpRequirePermission("personal.ver")]` dejaría sin acceso incluso a Admin (al no existir el código, no aparece en sus claims).

### Ajustes de frontend asociados (necesarios por A-01)
- `src/services/personalService.ts`: `getRoles` (`/configuracion/roles`) y `crearRol` (`/configuracion/roles`) ahora usan el endpoint administrativo en lugar del catálogo genérico de roles.
- `src/app/pages/Seguridad/SeguridadPage.tsx`: se retiró la opción `"Roles del Sistema"` del selector de catálogos (los roles se gestionan en la pestaña "Usuarios y roles").
- `src/services/configuracionService.ts`: se retiró `"roles"` del tipo `CatalogoTipo`.

### Verificación
- `dotnet build` (con las propiedades MSBuild que evaden el import de C# Dev Kit) → **0 errores, 0 advertencias**.
- `npm run typecheck` → OK (0 errores).
- `npm run test` → **63/63**.
- Archivos en UTF-8 sin BOM; sin `git commit` ni `git push`.

## 2026-12-24 - Corrección quirúrgica: finalización de mantenimientos, detalle completo y Ver hoja en solo lectura

### Alcance
Se corrigió únicamente el frontend de Vehículos. **No** se modificó la base de datos, el flujo de Mantenimiento rápido, Finanzas ni la seguridad de Fase 1.

### Punto 1 - Finalizar mantenimiento y liberar la unidad
- `MantenimientoModal.tsx`: nuevo prop `onFinalizar` (`:184`); al finalizar un mantenimiento `En proceso`, `handleSubmit` guarda la hoja completa y luego llama al endpoint existente mediante `onFinalizar` (`:364-365`, `:434-436`) en lugar de limitarse a enviar `estado: "Finalizado"` por el `PUT`.
- `VehiculosPage.tsx`: `finalizarMantenimientoPorId` (`:517-533`) usa `vehiculosService.finalizarMantenimiento` (`POST /api/vehiculos/mantenimientos/{id}/finalizar`), actualiza el detalle/unidad/target, recarga listado y estadísticas y emite cambios. Se conecta al drawer (`:900`) y al modal (`:939`).
- `MantenimientoTab.tsx` y `VehiculoDrawer.tsx` conservan el botón `Finalizar` para mantenimientos `En proceso` y usan el mismo flujo del padre; la unidad se libera al finalizar incluso cuando estaba bloqueada.

### Punto 2 - Hoja completa de una vez, sin «Guardar avance»
- `MantenimientoModal.tsx`: se eliminó el botón `Guardar avance`; el footer (`:489-540`) muestra `Cerrar` en solo lectura, `Cancelar` + `Guardar ingreso` en creación nueva, `Cancelar` + `Finalizar mantenimiento` cuando está `En proceso`, y `Cancelar` + `Guardar cambios` cuando ya está `Finalizado`.
- `VehiculosPage.tsx`: `guardarMantenimientoDesdeDetalle` (`:558-588`) actualiza el target y evita el toast prematuro cuando el guardado es el paso previo a la finalización por endpoint.

### Punto 3 - «Ver hoja» en solo lectura y «Ver detalle» completo
- `VehiculosPage.tsx`: estado `mantenimientoSoloLectura` (`:112`), activado desde `verMantenimientoAsignacion` para `Ver hoja` de mantenimientos completos (`:447`) y pasado como `readOnly` al modal (`:938`); se limpia al abrir/cerrar/editar otras hojas.
- `MantenimientoModal.tsx`: en `readOnly` se ignora el borrador, no se guarda borrador, `handleSubmit` no envía, el formulario queda dentro de `<fieldset disabled={readOnly}>` (`:544-888`), se oculta `DraftBanner` y no se muestran acciones de guardar/finalizar; título y descripción indican solo lectura (`:467-488`, `:497`).
- `DetalleAsignacionModal.tsx`: carga el `VehiculoMantenimiento` completo por `mantenimientoId` (`:86-120`) y muestra todos los campos agrupados por sistemas en `DetalleCompletoMantenimiento` (`:188-189`, `:264-341`): datos del servicio, pedales/controles, fluidos/motor, accesorios de emergencia, inspección estética/carrocería, bitácora y control de personal. La rama de mantenimiento rápido se conserva intacta y hay fallback con los datos de la asignación mientras carga.

### Verificación
- `npm run typecheck` → OK (0 errores).
- `npm run build` → OK.
- `npm run test` → **63/63** (10 archivos).
- Sin cambios de backend en esta tarea (no aplica `dotnet build`).
- Archivos modificados en UTF-8 sin BOM: `VehiculosPage.tsx`, `MantenimientoModal.tsx`, `DetalleAsignacionModal.tsx`. Sin `git commit` ni `git push`.

## 2026-12-24 - Adquisiciones (referencia, impresión oficial y firmas anuales) y notificaciones AM/PM

### Alcance
Cambios exclusivamente de frontend. **No** se modificó el esquema ni las tablas de la base de datos, `.csproj`, `global.json`, ni el flujo `finalizar`/`estado-operativo` de Vehículos. Las notificaciones sincronizan con los endpoints existentes (`GET /api/notificaciones`, `PATCH /api/notificaciones/{id}/leida`, `PATCH /api/notificaciones/leidas`).

### Adquisiciones
- `DonacionesPage.tsx`: helpers `codigoLectorUsb` (`:77`), `referenciaVisible` (`:86`) y `codigoParaImpresion` (`:91`). Civil conserva el recibo/libro; Central muestra el código del lector USB (material o `noRecibo` de respaldo) con fallback `Sin código`.
- Tabla (`:688-762`): Referencia muestra el código en monoespaciado, truncado con tooltip del valor completo y `tabular-nums`; Donante y Activo incluyen tooltip completo; Fecha y Valor usan `tabular-nums`; los valores KPI también usan `tabular-nums` (`:149`).
- Filtros (`:901-960`): `FiltroEliminados` se integró en la misma fila flex de búsqueda, origen y fechas; se eliminó la fila separada y no se agregaron columnas.
- Impresión (`:483-515`, `:1003-1010`): reemplaza la hoja genérica por `InventarioCentralPrintSheet`, conservando encabezado amarillo, columnas `Sub.`, `Codigo`, `Descripcion del activo`, `Valor`, fila `Total de Inventario (AÑO)` y bloque de firmas. Título `Sub estacion 33 de Bomberos Voluntarios San Lucas Toliman, Solola. [MES AÑO]` calculado con `periodoAdquisiciones` (`:107`) y año con `anioAdquisiciones` (`:117`). Respeta búsqueda, origen, fechas, papelera y permisos de impresión.
- `AvisosImportantesModal`: los avisos de adquisiciones se navegan con módulo normalizado `donaciones`/`Adquisiciones`.

### Firmas anuales reutilizables
- `firmasOficiales.ts`: `resolverAnioFirmas` (`:30`), `claveFirmaAnual` (`:36`), `esClaveFirmaOficial` (`:40`) y `buildFirmasOficiales(parametros, anio)` (`:50`). Claves anuales `{CLAVE}_{AÑO}_CARGO` y `{CLAVE}_{AÑO}_NOMBRE` en `parametros_sistema`; si faltan, usa cargo por defecto y nombre legacy configurado o default. Las claves anuales se excluyen de “Otros parámetros”.
- `SeguridadPage.tsx`: selector de año (`:1195`), edición de cargo y nombre por cada directivo del año (`:1213-1244`), sección de nombres base de respaldo (`:1247-1272`) y guardado con validación de año (`:595-624`).
- Impresiones actualizadas para resolver firmas según el año del documento: `InventarioPage.tsx` valorizado (`:1286-1289`, usa año filtrado), `CuponesTab.tsx` (`:257`, usa año/mes), `ReportesPage.tsx` (`:377-380` y PDF `:566-581`, usa año(s) del reporte), y Adquisiciones (`DonacionesPage.tsx:512`).

### Notificaciones (2 ventanas diarias)
- `alerts.ts`: ventana diaria por usuario con fecha/hora de Guatemala, AM (00:00-11:59) y PM (12:00-23:59): `getVentanaAvisosActual` (`:208`), `avisosYaMostradosEnVentana` (`:229`) y `marcarVentanaAvisosMostrada` (`:236`), persistidas en `localStorage` con clave por usuario (`sub33.avisos.ventana.<usuario>`).
- `AvisosImportantesModal.tsx`: comprueba la ventana antes de abrir y la marca solo al mostrar avisos (`:159-195`, `:285-288`); temporizador de 30 s para detectar cambio AM/PM con la aplicación abierta (`:162-169`). Los avisos se agrupan por módulo con etiqueta y contador por módulo (`:305-327`, `:425-440`), contador total (`:408-420`) y prioridad (`prioridadNotificacion`, `:90-106`) ordenando grupos y tarjetas por criticidad/alta prioridad, con insignias `Crítica`/`Alta`.
- La apertura/cierre con “Continuar” no marca notificaciones como leídas. `cerrar` y `revisar` llaman a `marcarNotificacionLeida` (`:343-370`), que usa `notificacionesService.marcarLeida` y emite `notificaciones` para refrescar la campana. Revisar también marca leída antes de navegar.

### Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK.
- `npm run test` -> **63/63** (10 archivos).
- Sin cambios de backend; no aplica `dotnet build`.
- Archivos de la tarea verificados en UTF-8 sin BOM; sin `git commit` ni `git push`.

## 2026-12-24 - Cierre de impresión A4, origen unificado de Vehículos, Ver hoja rápida en solo lectura, foco y descarte definitivo de avisos

### Alcance
Cambios exclusivamente de frontend. **No** se modificó el esquema ni las tablas de PostgreSQL, `.csproj`, `global.json`, ni el flujo `finalizar`/`estado-operativo` de Vehículos. Se conservan las **63/63** pruebas.

### Punto 1 - Impresión Central en A4 horizontal
- `InventarioCentralPrintSheet.tsx:21`: `@page { size: A4 landscape; margin: 0.748in 0.709in; }` (antes Carta vertical). La hoja usa Times New Roman, tabla en 10pt y encabezado amarillo (`:30-34`, `:40-46`); columnas alineadas con la referencia (`Sub.` 9.14%, `Codigo` 11.27%, `Valor` 20.4%). Se respetó el título mensual, la fila `Total de Inventario (AÑO)` y el bloque de firmas; no se copió `SEED`, `localStorage` ni el panel HTML de `inventario-activos-excel (1).md`.

### Punto 2 - Origen unificado de Vehículos a "Donado"
- `VehiculoFormModal.tsx`: `EMPTY.origen` (`:79`) y `fromVehiculo.origen` (`:107`) fijan `"Donado"`; el selector de origen se sustituye por un campo deshabilitado `Donado` (`:478`). `esDonado` queda siempre cierto, por lo que los datos de adquisición (donante, DPI/NIT, teléfono, fecha y recibo) se muestran y validan siempre; el payload conserva `origen: form.origen`.
- `vehiculos.ts:8`: el tipo `OrigenVehiculo` conserva `"Compra Propia" | "Donado"` para no romper la lectura de registros históricos; la creación/edición ya no puede emitir `"Compra Propia"`.

### Punto 3 - "Ver hoja" de mantenimiento rápido en solo lectura
- `MantenimientoRapidoModal.tsx`: nueva prop `readOnly` (`:17`); `soloLectura` (`:57`) deshabilita descripción, fecha, costo y motivo (`:224`, `:243`, `:270`, `:306`), omite el guardado en `handleSubmit` (`:92`) y oculta el botón `Guardar mantenimiento rápido` (`:333`) dejando solo `Cerrar`. El título cambia a `Detalle de Asignación (Mantenimiento Rápido)` (`:158`).
- `VehiculosPage.tsx`: estado `mantRapidoSoloLectura` (`:122`); `verMantenimientoAsignacion` lo activa en la rama rápida (`:444`) y se desactiva en `registrarDesdeAsignacion` (`:391`), `abrirHojaMantenimiento` (`:498`), `onEditar` (`:781`) y al cerrar (`:975`); se pasa como `readOnly` (`:970`).

### Punto 4 - Foco y restauración del Drawer
- `drawer.tsx`: `onClose` estabilizado en `onCloseRef` (`:57-58`) para que el efecto no dependa de su identidad; la captura del elemento a restaurar ocurre solo en la transición a abierto (`:61-67`) y no se sobrescribe con el panel; el foco se restaura únicamente si el elemento sigue conectado al documento (`:110`). Se eliminó la dependencia `[open, onClose]` que re-ejecutaba limpieza/captura en cada render.

### Punto 5 - Descarte definitivo e idempotencia de avisos
- `notificacionesService.ts`: `marcarLeida` deduplica llamadas en vuelo con `leidasEnProceso` (`:6`, `:12-22`), evitando PATCH redundantes a la misma notificación.
- `AvisosImportantesModal.tsx`: filtra avisos ya descartados al cargar, tanto notificaciones (`:229`) como borradores (`:207`), vía `isDismissed`; agrega `signature` a los avisos (`:215`, `:255`). `cerrar` y `revisar` ahora también llaman `dismissAlert` (`:364`, `:377`) para que el aviso desaparezca definitivamente del modal y de la campana, sin vaciar avisos pendientes.

### Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK.
- `npm run test` -> **63/63** (10 archivos).
- Sin cambios de backend; no aplica `dotnet build`.
- Archivos modificados en UTF-8 sin BOM; sin `git commit` ni `git push`.

## 2026-12-25 - Impresión unificada de Inventario Central, encabezados/pies de navegador y pie extra

### Alcance
Cambios exclusivamente de frontend. **No** se modificó el esquema ni las tablas de PostgreSQL, `.csproj`, `global.json` ni el flujo de Vehículos. **No** se tocaron los archivos de Cupones de Vehículos (`CuponesTab.tsx`, `ReporteCuponesPrintModal.tsx`) ni sus pruebas. Sin `git commit` ni `git push`.

### Punto 1 - Inventario usa la hoja Central unificada
- `src/app/components/print/InventarioCentralPrintSheet.tsx`: nueva ubicación compartida de la hoja Central (Inventario y Adquisiciones Central); se eliminó la versión anterior en `src/app/pages/Inventario/InventarioCentralPrintSheet.tsx`. Conserva solo la tabla oficial: `@page { size: A4 landscape; margin: 0; }` (`:28`), márgenes visuales con `padding: 0.748in 0.709in` (`:30`), `table-layout: fixed` (`:39`), `colgroup` 9.14% / 11.27% / 59.2% / 20.4% (`:42-45`), cabeceras `#ffff00` (`:55-71`), `thead { display: table-header-group; }` (`:53`), `tr { break-inside: avoid; }` (`:54`), `tfoot` cerrado con borde 2px `#000`, sin huecos y total `white-space: nowrap` (`:85-103`, `:188-197`), fila `Total de Inventario (AÑO)` (`:193`) y `FirmaDirectivaBlock` (`:201`). Sin controles, `SEED`, `localStorage` ni textos extra. El `afterprint` limpia la regla inyectada y notifica `onClose` (`:130-146`).
- `src/app/pages/Inventario/InventarioPage.tsx`: import actualizado en `:43`; ItemsTab dejó de usar `usePrintList` y `PrintSheetHost` (tabla vieja de 7 columnas) y ahora usa `handleImprimir` (`:334-375`), que consulta `inventarioService.getItems` con búsqueda, stock, papelera, origen y fechas vigentes (`:339-348`), arma filas `{ subestacion, codigo, descripcion, valor }` (`:356-363`), título oficial con `nombrePeriodo` (`:364-366`), año del filtro (`:351-355`) y firmas con `buildFirmasOficiales` (`:368`); botón protegido por `puedeImprimir("inventario")` (`:887-891`) y render de `InventarioCentralPrintSheet` (`:1083-1090`). Se conservan filtros, permisos y `useDataChanged("inventario", ...)` (`:107`, `:430`); ValorizadoTab sigue con la misma hoja (`:1444-1451`).
- `src/app/pages/Donaciones/DonacionesPage.tsx`: import actualizado a `@/app/components/print/InventarioCentralPrintSheet` (`:48`); el render de Central (`:1052-1059`) sigue usando la hoja compartida.

### Punto 2 - `@page` con margen 0 y sin pie extra
- `src/styles/print.css`: se agregó `@page { margin: 0; }` dentro de `@media print` (`:6`), complementando `buildPageCss` de `src/app/components/print/printFormat.tsx` (`:10`, ya con `@page { size: ...; margin: 0; }`), para que el navegador no dibuje fecha/hora, `Sub33`, `localhost` ni `1/1` en Inventario, Adquisiciones (Central y Civil) y demás impresiones.
- `src/app/components/print/PrintSheet.tsx`: se eliminó la prop `footerText` (`:8-19`) y el `<footer>` extra `"Subestación 33, San Lucas Tolimán - Sololá"`; el contenido termina en el bloque de firmas (`:123-128`).
- `src/app/components/print/PrintDetailSheet.tsx`: se eliminó el `<footer>` extra `"Subestación 33, San Lucas Tolimán - Sololá"`; la tabla de campos cierra el contenido (`:104-105`).
- `src/app/pages/Reportes/ReportesPage.tsx`: se eliminó el prop `footerText="Subestación 33, San Lucas Tolimán - Sololá"` del `<PrintSheet>` (`:434-444`).
- Sin cambios adicionales en `PrintSheetHost.tsx`, `PrintDetailHost.tsx` ni `PrintFlow.tsx`: se conserva el montaje antes de `window.print()` (temporizador de 150 ms) y la limpieza/cierre en `afterprint` (`PrintSheetHost.tsx:21-33`, `PrintDetailHost.tsx:18-30`, `PrintFlow.tsx:28-38`).

### Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3068 módulos).
- `npm run test` -> **63/63** (10 archivos; incluye `ReporteCuponesPrintSheet.test.tsx` sin cambios).
- Sin cambios de backend; no aplica `dotnet build`.
- Archivos de la tarea verificados en UTF-8 sin BOM; sin `git commit` ni `git push`.

## 2026-12-25 - Estabilidad de Mantenimiento, márgenes de impresión, selector Anual/Por mes y auditoría

### Alcance
Cambios exclusivamente de frontend. **No** se modificó el esquema ni las tablas de PostgreSQL, `.csproj`, `global.json` ni el flujo de Vehículos. **No** se tocaron Cupones de Vehículos (`CuponesTab.tsx`, `ReporteCuponesPrintModal.tsx`, sus hojas ni sus pruebas). Sin `git commit` ni `git push`.

### Punto 1 - Crash nulo en `MantenimientoTab.tsx`
- Causa raíz: el pie del `Drawer` se renderizaba aunque `detalle` fuera `null` y evaluaba `detalle.estado` sin guarda (línea ~313); `tsconfig.json` tiene `"strict": false`, por lo que TypeScript no lo detectó.
- `src/app/pages/Vehiculos/components/MantenimientoTab.tsx`: la lista de vehículos se normaliza a arreglo con elementos válidos (`:76-77`, `:80`) y el efecto de autoselección usa el primer vehículo válido; `recargarLista` normaliza la respuesta de mantenimientos (`:94`); `totalCosto` y `enProceso` usan encadenamiento opcional (`:110-112`); `finalizar` acepta `VehiculoMantenimiento | null` y retorna temprano si falta vehículo, mantenimiento o callback (`:144-145`); el selector usa `listaVehiculos` (`:252`); `onRowClick` ignora filas nulas (`:282`); el pie usa `detalle?.estado` y guarda el clic (`:317-318`).
- Revisión de vecinos sin cambios necesarios: `DetalleMantenimientoRapidoModal` ya retorna `null` sin mantenimiento; `formatFechaCorta`/`formatMoneda` y `esTipoMantenimientoRapido` toleran valores nulos.

### Punto 2 - Encabezados/pies de navegador en impresión (sin Cupones)
- `src/app/components/print/printFormat.tsx:10`: `buildPageCss` emite `@page { size: ...; margin: 0; }` a nivel superior además de dentro de `@media print`, para que la regla se aplique aunque el navegador ignore `@page` anidado.
- `src/styles/print.css:5,8`: `@page { margin: 0; }` a nivel superior y dentro de `@media print`; `:49` agrega `box-sizing: border-box` a `.print-sheet`/`.print-area`; `:52-55` añade una compensación segura de márgenes internos (`padding: 10mm 12mm`) solo para `.print-sheet` sin clase `.ic-print-sheet`, sin hijo directo con `padding` inline y sin `table.excel-table` directo, evitando doble padding en hojas que ya lo aplican, en Central y en Cupones.
- Las hojas no-Cupones conservan su padding interno propio (`PrintSheet`, `PrintDetailSheet`, `InventarioCentralPrintSheet` `.ic-print-sheet` 0.748in/0.709in, etc.); no se alteró `CuponesTab.tsx` ni su `@page` de 8 mm.
- Nota operativa: si Chrome/Edge en Windows sigue mostrando fecha/título/URL o numeración, desactivar **"Encabezados y pies de página"** en el diálogo de impresión; el navegador no permite suprimirlos por CSS en todos los casos.

### Punto 3 - Selector de periodo de impresión (Anual / Por mes)
- Nuevo `src/app/components/print/PrintPeriodSelector.tsx`: tipos `ModoImpresion` (`:3`) y `PeriodoImpresion` (`:5`), `periodoImpresionInicial()` (`:16`), `rangoImpresion()` (`:21`) que devuelve `desde`/`hasta` (año completo o primer/último día del mes con años bisiestos), `anio` y `titulo` (`Año YYYY` o `Mes YYYY`), y el componente `PrintPeriodSelector` (`:56`) con selects accesibles de modo, mes (solo en `Por mes`) y año (rango actual-5 a actual+1), con prop `disabled`.
- `src/app/pages/Inventario/InventarioPage.tsx`: import (`:44`); ItemsTab agrega estado de periodo (`:271`), `handleImprimir` consulta `inventarioService.getItems` con `rango.desde`/`rango.hasta` (`:314-352`), conserva búsqueda, stock, origen y papelera, y usa `rango.anio`/`rango.titulo` para firmas y título; selector junto al botón dentro de `puedeImprimir("inventario")` (`:866-872`); render de `InventarioCentralPrintSheet` (`:1067`). ValorizadoTab agrega estado y handler `handleImprimirValorizado` (`:1200`, `:1262-1296`) que prepara la impresión con el periodo elegido, consulta 1000 ítems, arma firmas y abre la hoja; selector y botón con estado `Preparando...` (`:1361-1368`); render con `printRows`/`printTitulo`/`printAnio`/`printFirmas` (`:1452`). Los filtros de pantalla (`desde`/`hasta`, `vdesde`/`vhasta`) y permisos no cambiaron.
- `src/app/pages/Donaciones/DonacionesPage.tsx`: import (`:49`) y estado de periodo (`:411`); `handleImprimirCentral` (`:458-495`) y `handleImprimirCivil` (`:497-532`) usan `rangoImpresion` para las fechas de consulta, año de firmas y título Central (`Año YYYY` / `Mes YYYY`); selector junto a los botones dentro de `vista === "registros" && puedeImprimir("donaciones")` (`:879-882`); el resumen de filtros de Civil ahora muestra `Origen: Civil`, `Periodo: ...`, búsqueda y papelera (`:1039-1045`). Se retiraron helpers locales de periodo que quedaron sin uso; filtros de pantalla y permisos intactos.

### Punto 4 - Verificación, regresiones y auditoría de seguridad
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3069 módulos).
- `npm run test` -> **63/63** (10 archivos; incluye `ReporteCuponesPrintSheet.test.tsx` sin cambios).
- Revisión cruzada sin regresiones detectadas en Inventario (Items/Valorizado), Adquisiciones (Central/Civil), Vehículos (Mantenimiento) y módulos de impresión; Cupones sin tocar.
- Auditoría de seguridad en archivos tocados/nuevos: sin `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `localStorage`/`sessionStorage` ni secretos/credenciales; los valores de los selectores son constantes controladas y todo texto se renderiza vía JSX escapado; las consultas de impresión usan los mismos servicios y permisos existentes. Sin hallazgos críticos nuevos.
- Archivos de la tarea verificados en UTF-8 sin BOM (`BOM=False`); sin `git commit` ni `git push`.

## 2026-12-25 - Retiro del selector de periodo y limpieza de márgenes de impresión (Inventario, Adquisiciones y Finanzas)

### Alcance
Cambios exclusivamente de frontend, sin `git commit` ni `git push`. **No** se tocaron `CuponesTab.tsx`, `ReporteCuponesPrintModal.tsx` ni sus pruebas, ni el flujo de Vehículos. Tampoco se modificó `global.json` (cambio local preexistente). El `@page { margin: 8mm; }` propio de Cupones conserva su comportamiento al no usar `!important` en la regla global de `print.css`.

### Punto 1 - Retiro del selector extra de periodo (Anual / Por mes)
- `src/app/pages/Inventario/InventarioPage.tsx`: se eliminó el import y los estados `periodoImpresion` de Items y Valorizado, y los `<PrintPeriodSelector>` de ambos botones (`:890`, `:1379`). Se restauraron los helpers locales `capitalizar` (`:61`), `nombrePeriodo` (`:65`) y `anioDesdeFiltros` (`:83`). Items consulta ahora con `desde`/`hasta` de pantalla (`:341-371`), usa `nombrePeriodo(desde, hasta)` en el título (`:368`), año de filtro para firmas y `setPrintAnio` (`:370-371`), y conserva `puedeImprimir("inventario")` (`:890`). Valorizado consulta con `vdesde`/`vhasta` (`:1280-1306`), título con `nombrePeriodo(vdesde, vhasta)` (`:1303`) y firmas del año del filtro (`:1305-1306`). `useDataChanged("inventario", ...)`, permisos, filtros y hojas `InventarioCentralPrintSheet` (`:1086`, `:1465`) intactos.
- `src/app/pages/Donaciones/DonacionesPage.tsx`: se eliminó el import, el estado `periodoImpresion` y el `<PrintPeriodSelector>` del bloque de botones Central/Civil (`:905-913`). Se restauraron `MESES_PERIODO` (`:98`), `fechaFiltro` (`:103`), `periodoAdquisiciones` (`:109`) y `anioAdquisiciones` (`:126`). `handleImprimirCentral` (`:489-525`) y `handleImprimirCivil` (`:527-560`) consultan con `desde`/`hasta` de pantalla, calculan año con `anioAdquisiciones(desde, hasta)` (`:505`, `:543`) y título Central con `periodoAdquisiciones(desde, hasta)` (`:515`); el resumen de filtros Civil usa el mismo cálculo (`:1064`). Permisos `vista === "registros" && puedeImprimir("donaciones")`, botones, `PrintSheetHost` (`:1059`) y `useDataChanged` intactos.
- `src/app/components/print/PrintPeriodSelector.tsx`: eliminado; no quedan referencias ni tests que lo importen.

### Punto 2 - Márgenes de impresión y contenedor sin padding
- `src/styles/print.css`: se mantiene `@page { margin: 0; }` a nivel superior (`:5`) y dentro de `@media print` (`:8`); las hojas `.print-sheet`/`.print-area` ahora fuerzan `padding: 0 !important` (`:39-50`) y se retiró la regla fallback que añadía `padding: 10mm 12mm` al contenedor. El padding interno de cada hoja se conserva: `PrintSheet.tsx:80`, `PrintDetailSheet.tsx:71`, `InventarioCentralPrintSheet.tsx:30` y las hojas de Vehículos/Emergencias/Actas.
- `src/app/components/print/printFormat.tsx`: `buildPageCss` (`:10`) emite `margin: 0 !important` en `@page` superior y en `@media print`, de modo que `injectPrintPageRule` prevalece sobre reglas `@page` no deseadas; `PrintSheetHost.tsx:23` y `PrintDetailHost.tsx:20` lo aplican antes de imprimir.
- `src/app/components/print/InventarioCentralPrintSheet.tsx`: `@page { size: A4 landscape; margin: 0 !important; }` (`:28`); el portal ahora separa el contenedor `<div className="print-sheet">` (`:153`) del contenido con padding `<div className="ic-print-sheet">` (`:154`, padding `0.748in 0.709in` en `:30`), conservando tabla y firmas dentro del área imprimible segura.
- Finanzas se verificó sin cambios de código: `FinanzasPage.tsx` usa `PrintSheetHost` (`:575`) y `PrintDetailHost` (`:582`) con `usePrintList`/`usePrintDetail` (`:140`, `:159`), por lo que recibe la regla `@page` con margen 0 y el padding interno de `PrintSheet`/`PrintDetailSheet`; no tiene CSS ni portal de impresión propio.

### Punto 3 - Verificación, regresiones y auditoría de seguridad
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3068 módulos).
- `npm run test` -> **63/63** (10 archivos; incluye `ReporteCuponesPrintSheet.test.tsx`, `finanzas.test.ts`, `finanzas.integration.test.ts` y pruebas de Cupones sin cambios).
- Revisión cruzada sin regresiones detectadas en Inventario (Items/Valorizado), Adquisiciones (Central/Civil), Finanzas, Vehículos y Cupones; `PrintPeriodSelector.tsx` eliminado y sin referencias.
- Auditoría de seguridad en archivos tocados: sin `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval`, `new Function`, `localStorage`/`sessionStorage`, `document.cookie` ni secretos/credenciales; los textos siguen renderizados vía JSX escapado, las consultas usan los servicios existentes y los permisos `puedeImprimir` se mantienen. Sin hallazgos críticos nuevos.
- Archivos de la tarea verificados en UTF-8 sin BOM; sin `git commit` ni `git push`.

## 2026-12-25 - Exportación a Excel de Vehículos › Cupones (botón "Descargar Excel")

### Alcance
Cambios exclusivamente de frontend en el módulo Vehículos › Cupones, sin `git commit` ni `git push`. **No** se modificó la impresión: `ReporteCuponesPrintModal.tsx`, `ReporteCuponesPrintSheet`, `FirmaDirectivaBlock.tsx`, `firmasOficiales.ts`, `print.css` ni el flujo `imprimirReporte` / `window.print()` quedaron intactos. Tampoco se tocó el servicio (`vehiculosService.getReporteImpresion`) ni los tipos de `@/types/vehiculos`. No se agregaron dependencias nuevas: `exceljs` ya estaba en `package.json` (`:51`).

### Punto 1 - Nuevo exportador de Excel
- `src/app/pages/Vehiculos/utils/exportarReporteCuponesExcel.ts` (nuevo): `construirLibroCupones` (`:139`) replica el diseño de la hoja impresa con las mismas 15 columnas (`ANCHOS` derivados de `PORCENTAJES` con `FACTOR_ANCHO`), encabezados combinados (DATOS DEL VEHICULO / DATOS DE CUPONES), grises de encabezado/subencabezado, fila "SE RECIBIERON CUPONES", detalle con firmas como imagen, tres filas separadoras, los tres totales y el bloque de firmas de la directiva. Los montos/números se guardan como números reales con formato (`FORMATO_Q`, `0`, `0.00`, `General`); fechas como `dd/mm/aaaa`; `nombreArchivoCupones` (`:285`) genera `Reporte_Cupones_MES_AAAA.xlsx` y `descargarReporteCuponesExcel` (`:291`) escribe el buffer y descarga el `.xlsx`. El import de `exceljs` es dinámico (`import("exceljs")` dentro de `construirLibroCupones`), por lo que la librería solo se descarga al usar el botón (Vite la emite como chunk `exceljs.min-*.js`).
- Nota de tipos: `pageSetup.paperSize` usa `PAPEL_EXCEL as unknown as PaperSize` (`:273`, `import type { PaperSize }` en `:1`) porque el enum `PaperSize` de `exceljs` no incluye el miembro `Letter = 1` (Carta). Es el único ajuste mínimo de tipos sobre el código de la guía.

### Punto 2 - Integración en `CuponesTab.tsx`
- Import de `FileSpreadsheet` junto a los demás íconos (`:3`) e import de `descargarReporteCuponesExcel` (`:33`).
- Estado `descargandoExcel` (`:109`) y función `descargarExcel` (`:299-310`) que consulta `vehiculosService.getReporteImpresion(anio, mes)` y `cargarFirmasActuales()` (los mismos datos que la impresión) y descarga el Excel, con `toast.error` ante fallos.
- Botón "Descargar Excel" (`:391-393`) justo después del botón Imprimir, con la **misma condición de permiso** (`permisosVehiculos.imprimirCupones`) y el mismo `disabled={filas.length === 0}`; usa `loading={descargandoExcel}`.

### Punto 3 - Verificación, regresiones y auditoría de seguridad
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3073 módulos; incluye chunk `exceljs.min-*.js` de 940 kB por carga dinámica).
- `npm run test` -> **63/63** (10 archivos; `ReporteCuponesPrintSheet.test.tsx` y `cupones.test.ts` sin cambios y en verde).
- Impresión sin tocar: `imprimirReporte`, `ReporteCuponesPrintSheet` y `@page` de Cupones siguen funcionando igual; el botón Imprimir conserva su comportamiento.
- Auditoría de seguridad: el exportador no usa `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `localStorage`/`sessionStorage` ni secretos; los datos del reporte provienen del mismo servicio existente y todo texto se escribe en celdas vía `exceljs` (sin HTML). Sin hallazgos críticos nuevos.
- Archivos de la tarea verificados en UTF-8 sin BOM; sin `git commit` ni `git push`.

## 2026-12-25 - Directiva / Firmas Oficiales simplificada y limpieza de textos en Cupones

### Alcance
Cambios mínimos de frontend, sin `git commit` ni `git push`. No se tocaron esquema/tablas de BD, `.csproj`, `global.json` ni el flujo `finalizar`/`estado-operativo` de Vehículos. Tampoco se modificaron campos, cálculos, permisos ni el flujo de impresión de Cupones; `FirmaDirectivaBlock` y los reportes existentes quedan intactos en su API y funcionamiento.

### Punto 1 - Directiva / Firmas Oficiales (4 cargos fijos, sin historial por año)
- `src/app/pages/Seguridad/SeguridadPage.tsx`: se eliminaron los estados `anioFirmas` y `firmasAnioError`, la variable `anioFirmaActivo`, la validación de año en `handleGuardarFirmas` (`:589`) y los imports de `claveFirmaAnual`/`resolverAnioFirmas` (`:36-38`). La UI de Catálogos (`:1174-1208`) ahora muestra solo 4 entradas editables de nombre con el cargo fijo como etiqueta (Director, Jefe, Secretario y Tesorero de 33 Compañía), sin selector de año, sin bloque anual y sin la sección "Nombres base (respaldo)"; conserva un único botón "Guardar Firmas". El guardado mantiene la validación de campos obligatorios, el guardado en `parametros_sistema`, el aviso de éxito y la recarga de parámetros.
- `src/app/components/print/firmasOficiales.ts`: `buildFirmasOficiales` (`:51-61`) ahora usa el cargo fijo `f.cargo` (`:59`) y prioriza el nombre base `f.clave` (`:60`), de modo que los cambios guardados desde la nueva UI aplican a todos los reportes. Se conserva el fallback a la clave anual histórica (solo lectura, compatibilidad con datos ya guardados) y, si no hay valor, el fallback a `f.defaultNombre`; `FirmaDirectivaBlock` no requirió cambios.
- `esClaveFirmaOficial` se mantiene para excluir tanto las claves base como las históricas anuales de "Otros parámetros".

### Punto 2 - Vehículos → Cupones (`Configurar período`)
- `src/app/pages/Vehiculos/CuponesTab.tsx`: en `PeriodoModal` se eliminaron los dos textos aclaratorios, uno tras el bloque "Reporte Oficial" (antiguo `:1025-1027`, zona actual `:1016-1026`) y otro tras el campo "Notas" (antiguo `:1039-1041`, zona actual `:1027-1036`). No se modificaron campos, cálculos, permisos, `Configurar período` ni la impresión.

### Punto 3 - Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3073 módulos).
- `npm run test` -> **63/63** (10 archivos, incluido `ReporteCuponesPrintSheet.test.tsx`).
- Archivos de la tarea verificados en UTF-8 sin BOM; sin `git commit` ni `git push`.

## 2026-12-26 - Impresión PDF (inventario central, adquisiciones central y reportes) + limpieza de Control de personal

### Alcance
Cambios quirúrgicos de frontend y backend, sin `git commit` ni `git push` y sin migraciones destructivas. No se borraron columnas/tablas de PostgreSQL (las columnas históricas `piloto_voluntario`, `escuadra`, `jefe_servicio` siguen existiendo). No se tocaron `print.css`, `printFormat.tsx`, `PrintSheet.tsx`, `PrintDetailSheet.tsx`, `PrintSheetHost.tsx`, `PrintDetailHost.tsx`, `FirmaDirectivaBlock.tsx` ni `firmasOficiales.ts`. `jspdf` ya estaba en `package.json` (`:54`), no se instaló nada.

### Punto 1 - PDF de inventario central y adquisiciones central
- `src/app/components/print/inventarioCentralPdf.ts` (nuevo): `construirPdfInventarioCentral({ titulo, anio, rows, firmas })` usa `await import("jspdf")` y dibuja el reporte en A4 horizontal (`841.89 x 595.28`) con columnas `Sub./Codigo/Descripcion del activo/Valor`, encabezado y total amarillos, firmas 3+1, paginación con encabezado repetido y `doc.setProperties({ title })`. `imprimirPdf(blob, titulo)` crea un iframe oculto y llama `win.print()`, de modo que no aparecen fecha/hora/título/URL del navegador.
- `src/app/components/print/InventarioCentralPrintSheet.tsx`: conserva exactamente `export` y props `{ open, rows, firmas, titulo, anio, onClose }`; ahora muestra una vista previa con botones "Cerrar"/"Imprimir" y genera el PDF con `construirPdfInventarioCentral`. Mantiene `injectPrintPageRule("A4", "landscape")` y `setPrintTitle` (capturando el restaurador devuelto para limpiar en el cleanup).
- Inventario y Adquisiciones conservan su flujo actual: `InventarioPage` (`handleImprimir`, `handleImprimirValorizado`) y `DonacionesPage` (`handleImprimirCentral`) siguen pasando las mismas props al mismo componente; no se tocaron sus handlers.

### Punto 2 - Impresión general tabular del módulo Reportes
- `src/app/components/print/reporteGeneralPdf.ts` (nuevo): `generarPdfReporteGeneral({ titulo, columnas, filas, firmas })` reproduce el mismo diseño (A4 horizontal, encabezado/total amarillos, firmas 3+1, columnas dinámicas con anchos calculados por longitud de contenido, encabezado repetido por página).
- `src/app/pages/Reportes/ReportesPage.tsx`: la impresión tabular (Personal, Inventario, Adquisiciones, Vehículos, Finanzas) ahora usa `generarPdfReporteGeneral` + `imprimirPdf` a través de un botón "Imprimir" con estado `pdfTablaGenerando`; el módulo Emergencias conserva `PrintFlow`/`EstadisticaServiciosSheet` y su botón "Descargar PDF". Se retiraron de este flujo los imports/usos de `PrintSheet`, `filtrosResumen`, `impresoPor` y `useAuth`.

### Punto 3 - Vehículos › Cupones (quitar CSV)
- `src/app/pages/Vehiculos/CuponesTab.tsx`: eliminado el botón "Exportar CSV" y la función `exportar()`, junto con los imports `Download` y `descargarCsv`/`toCsv`. Quedan intactos la impresión (`ReporteCuponesPrintModal.tsx`, `@page`, firmas) y el botón "Descargar Excel".

### Punto 4 - Vehículos › Historial (modal centrado)
- `src/app/pages/Vehiculos/components/MantenimientoTab.tsx`: el detalle pasó de `Drawer` (`side="right"`) a `Modal` centrado (`size="lg"`, `variant="glass"`), conservando título, contenido, acciones (Imprimir/Finalizar/Editar/Reactivar/Eliminar) y permisos; el badge de estado y el tipo se muestran ahora dentro del cuerpo. El scroll interno lo aporta el contenedor del `Modal`.

### Punto 5 - Control de personal (Asignaciones y mantenimiento)
- `DetalleAsignacionModal.tsx`: "Piloto permanente" -> "Piloto"; se ocultaron "Piloto voluntario", "Escuadra" y "Jefe de servicio" del bloque "Control de personal"; el valor usa `pilotoPermanente || pilotoVoluntario` (fallback histórico).
- `AsignacionesTab.tsx` + `VehiculosPage.tsx`: retirada la acción "Imprimir" de Asignaciones (botón, prop `onImprimir`, estado `printAsignacion` y render de `AsignacionPrintModal`), sin afectar la pestaña.
- `MantenimientoModal.tsx`: eliminados del `FormState`/`EMPTY`/`fromMantenimiento` los campos `pilotoVoluntario`, `escuadra`, `jefeServicio`; etiqueta "Nombre piloto" -> "Piloto".
- `MantenimientoRapidoModal.tsx`: `quienHizo` ahora lee `pilotoPermanente || pilotoVoluntario || usuario` y guarda en `pilotoPermanente` (ya no en `pilotoVoluntario`).
- `DetalleMantenimientoRapidoModal.tsx`, `VehiculoDrawer.tsx`, `MantenimientoPrintSheet.tsx`, `AsignacionPrintSheet.tsx`: priorizan `pilotoPermanente` con fallback histórico `pilotoVoluntario`; "Nombre piloto" -> "Piloto"; "Personal: ..." -> "Piloto: ...".
- `src/types/vehiculos.ts`: `VehiculoMantenimientoCreate` ya no declara `pilotoVoluntario`, `escuadra`, `jefeServicio`.
- Backend `Backend_Sub33`: `VehiculoMantenimientoCreateDto` (DTOs/Vehiculos/VehiculoDtos.cs) eliminó `PilotoVoluntario`, `Escuadra`, `JefeServicio`; `Services/VehiculoService.cs` dejó de incluir `piloto_voluntario`, `escuadra`, `jefe_servicio` en el INSERT/UPDATE y sus parámetros. El DTO de lectura y el SELECT siguen exponiendo los campos históricos (`piloto_voluntario AS mantenimiento_piloto_voluntario`, etc.) sin tocar las columnas.

### Punto 6 - Firmas oficiales (coherencia verificada)
- `buildFirmasOficiales` (`firmasOficiales.ts:51-61`) prioriza nombre base actual (`f.clave`) → clave anual histórica (`claveFirmaAnual`) → `defaultNombre`, coherente con la UI de Seguridad ("Nombres actuales de la directiva para las impresiones...", que guarda y exige los 4 nombres actuales). No se detectó contradicción texto/comportamiento; sin cambios de código.

### Punto 7 - Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3073 módulos).
- `npm run test` -> **63/63** (10 archivos).
- Backend: `dotnet build Backend_Sub33/Backend_Sub33/Backend_Sub33.csproj` compila sin errores (salida a carpeta temporal para no tocar el `bin` en uso por el proceso en ejecución).
- Sin `git commit` ni `git push`; sin archivos duplicados; los archivos editados quedaron en UTF-8 sin BOM.

## 2026-12-27 - Reportes: firmas limpias y columnas reales de Adquisiciones

### Alcance
Ajustes mínimos de frontend en `ReportesPage.tsx` y `reporteGeneralPdf.ts`; sin cambios en backend, permisos, filtros ni en las páginas de Inventario/Adquisiciones. Sin `git commit` ni `git push`.

### Punto 1 - Firmas de la impresión tabular
- `src/app/components/print/reporteGeneralPdf.ts`: se retiraron los recuadros y el encabezado `"Firmas"`; ahora dibuja `F) ____`, nombre y cargo con el mismo diseño limpio de `inventarioCentralPdf.ts`, tres firmas arriba y una centrada abajo. Se conservan la paginación, el encabezado repetido y la fila de total.

### Punto 2 - Columnas de Adquisiciones en Reportes
- `src/app/pages/Reportes/ReportesPage.tsx`: Adquisiciones dejó de mostrar/imprimir `DPI`, `NIT`, `Tipo`, `Categoría`, `Estado` y `Creado`; ahora usa `Fecha`, `Referencia`, `Donante`, `Activo`, `Origen` y `Valor`, con la misma lógica de referencia, activo y origen que la página de Adquisiciones (sin modificarla). Se elimina el helper `splitDpiNit` sin uso y se conservan filtros, permisos y flujo de impresión.

### Punto 3 - Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3073 módulos).
- `npm run test` -> **63/63** (10 archivos).
- Archivos editados en UTF-8 sin BOM; sin `git commit` ni `git push` finales.

## 2026-12-27 - Adquisiciones Civil sin firmas y Reportes tabular unificado

### Alcance
Cambios quirúrgicos de frontend en `DonacionesPage.tsx` y `ReportesPage.tsx`; sin cambios en backend, esquema de base de datos, Cupones, Emergencias, `EstadisticaServiciosSheet.tsx`, `PrintFlow.tsx`, `InventarioCentralPrintSheet.tsx` ni `inventarioCentralPdf.ts`. El commit inicial `2ddc90f` (`Sistema 99.30%`) se realizó y subió antes de estos cambios; esta tanda queda sin `git commit` ni `git push`.

### Punto 1 - Adquisiciones › Impresión Civil sin firmas
- `src/app/pages/Donaciones/DonacionesPage.tsx`: se eliminó el estado `civilFirmas`, la carga de parámetros y la construcción de firmas en `handleImprimirCivil`, y ya no se pasa `firmas` a `PrintSheetHost` para el "Reporte de Adquisiciones Civil". Se conservan logos, encabezado, tabla, filtros, permisos y flujo de impresión; Adquisiciones Central e Inventario quedan intactos.

### Punto 2 - Reportes › Impresión tabular (incluida Finanzas)
- `src/app/pages/Reportes/ReportesPage.tsx`: la impresión tabular de Personal, Inventario, Adquisiciones, Vehículos y Finanzas vuelve a usar `PrintFlow` + `PrintSheet` (formato estándar tipo Excel de las demás impresiones), con resumen de filtros e `impresoPor`; se elimina el paso por el PDF amarillo con `Total de registros` (`generarPdfReporteGeneral`/`imprimirPdf`). Emergencias conserva su `PrintFlow` + `EstadisticaServiciosSheet` y su botón "Descargar PDF"; filtros y permisos se mantienen. `reporteGeneralPdf.ts` no requirió cambios.

### Punto 3 - Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3073 módulos).
- `npm run test` -> **63/63** (10 archivos).
- Sin `.md` nuevos; archivos editados en UTF-8 sin BOM; sin `git commit` ni `git push` finales.

## 2026-12-27 - Reportes: Inventario/Adquisiciones restaurados y Finanzas en formato estándar

### Alcance
Ajuste quirúrgico únicamente en `ReportesPage.tsx`; sin cambios en `DonacionesPage.tsx` (Adquisiciones Civil sin firmas se conserva), archivos de Inventario/Adquisiciones, `PrintFlow.tsx`, `EstadisticaServiciosSheet.tsx`, Cupones, backend ni base de datos. El commit inicial `5564f37` (`Sistema 99.30%`) se realizó y subió antes de estos cambios; esta tanda queda sin `git commit` ni `git push`.

### Punto 1 - Inventario y Adquisiciones restaurados
- `src/app/pages/Reportes/ReportesPage.tsx`: la impresión de Inventario y Adquisiciones (y el resto de módulos tabulares distintos de Finanzas) vuelve a usar el PDF tabular existente con `generarPdfReporteGeneral` + `imprimirPdf`, tal como estaba antes; no se modificó `reporteGeneralPdf.ts` ni el diseño de los módulos.

### Punto 2 - Finanzas en formato estándar
- `src/app/pages/Reportes/ReportesPage.tsx`: únicamente Finanzas usa ahora `PrintFlow` + `PrintSheet` (formato estándar tipo Excel, con encabezado, resumen de filtros e `impresoPor`, sin el PDF amarillo ni `Total de registros`). Emergencias conserva `EstadisticaServiciosSheet` y su botón "Descargar PDF"; filtros y permisos se mantienen.

### Punto 3 - Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3073 módulos).
- `npm run test` -> **63/63** (10 archivos).
- Sin `.md` nuevos; archivos editados en UTF-8 sin BOM; sin `git commit` ni `git push` finales.

## 2026-12-27 - Vehículos › Asignaciones: botón Imprimir solo para Admin

### Alcance
Cambios quirúrgicos únicamente en `AsignacionesTab.tsx` y `VehiculosPage.tsx`; sin cambios en Cupones, Reportes, Adquisiciones Civil, `InventarioCentralPrintSheet.tsx`, `inventarioCentralPdf.ts`, `AsignacionPrintSheet.tsx`, `AsignacionPrintModal.tsx`, backend ni esquema de PostgreSQL. Sin `git commit` ni `git push` finales.

### Punto 1 - Restaurar Imprimir por fila
- `src/app/pages/Vehiculos/components/AsignacionesTab.tsx`: se restauró la prop `onImprimir` y el botón por fila "Imprimir" con icono `Printer`, sin alterar "Ver detalle", "Registrar", "Ver hoja", "Reenviar" ni "Eliminar".
- `src/app/pages/Vehiculos/VehiculosPage.tsx`: se restauró el estado `printAsignacion`, el paso de `onImprimir` a `AsignacionesTab` y el render de `AsignacionPrintModal`, que reutiliza `AsignacionPrintSheet` con impresión directa tipo Carta vertical.

### Punto 2 - Permiso estricto solo Admin
- El botón "Imprimir" se renderiza únicamente con `isAdmin` en `AsignacionesTab`; `AsignacionesTab` ya retorna `null` para no Admin. En `VehiculosPage`, la pestaña Asignaciones y el modal de impresión también quedan condicionados por `isAdmin`, y el handler `onImprimir` vuelve a validar `isAdmin` antes de ejecutar la impresión. Los usuarios normales no ven la acción ni pueden abrir el flujo.

### Punto 3 - Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3075 módulos).
- `npm run test` -> **63/63** (10 archivos).
- Sin `.md` nuevos; archivos editados en UTF-8 sin BOM; sin `git commit` ni `git push` finales.

## 2026-12-28 - Ejecución quirúrgica de contratos y NULLs (referencia `AUDITORIA_NULLS_Y_CONTRATOS.md`)

### Alcance
Mejoras seguras de contrato/NULLs sin borrar historial, sin DDL destructivo y sin `git commit`/`git push`. No se ejecutó `DROP TABLE`/`DROP COLUMN` ni migraciones destructivas sobre `prueba_neon`. Intactos: `InventarioCentralPrintSheet.tsx`, `inventarioCentralPdf.ts`, `reporteGeneralPdf.ts`, `CuponesTab.tsx`, `ReporteCuponesPrintModal.tsx`, `EstadisticaServiciosSheet.tsx`, `PrintFlow.tsx` y demás impresiones aprobadas. No se crearon archivos `.md` nuevos.

### Punto 1 - Vehículos: preservar `origen` al editar
- `src/app/pages/Vehiculos/components/VehiculoFormModal.tsx`: `fromVehiculo` conserva `v.origen ?? "Donado"` (`:107`) en vez de forzar `"Donado"`; el campo deshabilitado "Origen" muestra `form.origen` (`:478`). Se evita corromper un `Compra Propia` histórico y disparar sincronizaciones erróneas hacia inventario/donaciones. `EMPTY.origen` sigue en `"Donado"` para altas nuevas (sin selector de origen).

### Punto 2 - Mantenimientos: no sobrescribir campos históricos no enviados
- `Backend_Sub33/.../Services/VehiculoService.cs` (`UpdateMantenimientoAsync`): `combustible_entrada`, `combustible_salida`, `estado_bateria`, `firma_piloto` y `firma_jefe_servicio` ahora usan `COALESCE(@Campo, columna)` (`:964-985`), de modo que una edición que no los envía conserva el valor previo en vez de dejarlo en `NULL`. `piloto_voluntario`, `escuadra` y `jefe_servicio` siguen omitidos del INSERT/UPDATE (columnas físicas intactas; solo `piloto_voluntario` se conserva como fallback de lectura).

### Punto 3 - Inventario / Donaciones: `categoria_inv_id`, categorías y no destruir historial
- `Backend_Sub33/.../DTOs/Inventario/InventarioDtos.cs`: `CategoriaInvId` pasa a `int?` en `InventarioItemCreateDto` y `InventarioItemUpdateDto`.
- `Backend_Sub33/.../Models/Entities/InventarioItem.cs` y `Data/AppDbContext.cs`: `CategoriaInvId` pasa a `int?` y se retira `[Required]`/`.IsRequired()`, alineando el modelo EF con la columna viva (nullable).
- `Backend_Sub33/.../Services/InventarioService.cs`: `UpdateItemAsync` normaliza `CategoriaInvId` (`<= 0 → null`, `:346`) igual que el alta; `DeleteItemAsync` deja de borrar físicamente `equipo_unidades` y `servicio_insumos_utilizados` y delega en `DarDeBajaAsync` (baja lógica: `estado='Baja'`, `fecha_baja`, `stock_actual=0` y movimiento `BAJA`), conservando el kardex y las asignaciones.
- `src/app/pages/Inventario/InventarioPage.tsx`: el alta por lector/envío explícito ya no manda `categoriaInvId: 0`; envía `categoriaInvId: null` (`:519`). `src/types/inventario.ts`: `categoriaInvId` pasa a `number | null` en Create/Update.
- `Backend_Sub33/.../Services/DonacionService.cs`: `MapearCategoria` mapea `"Equipo/Herramientas"` a `"Rescate"` (categoría válida del seed) en lugar de `"Equipo de Rescate"`; `UpdateAsync` deja de forzar `tipo='Material'`, `metodo_pago=NULL` y `no_comprobante=NULL` (`:579-594`), de modo que una donación `Monetaria` histórica conserva `tipo`, `metodo_pago` y `no_comprobante` al editarse.

### Punto 4 - Personal: alinear contrato de `estado`
- `src/app/pages/Personal/PersonalPage.tsx`: `estado` ya no se envía en el `PUT` de edición (solo en creación); el cambio de estado sigue siendo exclusivo de `ChangeEstadoAsync` (`PATCH /estado`), evitando el desfasaje UI/BD.
- `src/services/personalService.ts`: se retira `estado?` de `ActualizarPersonalDto` para reflejar que el PUT no admite estado.

### Punto 5 - Emergencias (sin cambios de código)
- `unidad_asignada_nombre` permanece como fuente operativa; `unidad_asignada_id` (columna/FK) y los circuitos `emergencia_insumos`/`servicio_insumos_utilizados` no se tocan ni se borran.

### Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3075 módulos).
- `npm run test` -> **63/63** (10 archivos).
- Backend: `dotnet build Backend_Sub33/Backend_Sub33/Backend_Sub33.csproj` compila **0 errores / 0 advertencias** (salida a carpeta temporal; el `bin` local está en uso por el proceso en ejecución).
- Cero archivos `.md` nuevos; sin migraciones destructivas; sin `git commit` ni `git push`.

## 2026-12-28 - Paso 2: donaciones monetarias a Finanzas e idempotencia por origen

### Alcance
Se migraron las donaciones monetarias nuevas (`Monetaria` + origen `Civil`) hacia `finanzas_transacciones` sin doble conteo, se hizo idempotente el vínculo por origen y se completó el contrato nullable de `CategoriaInvId`. Sin DDL, migraciones destructivas, `DROP TABLE`/`DROP COLUMN`, `git commit` ni `git push`; sin archivos `.md` nuevos (solo se actualizaron `MAPA_SISTEMA.md` y este archivo). No se tocaron impresiones aprobadas.

### Punto 1 - Helper idempotente y Finanzas automáticas
- `Backend_Sub33/.../Services/FinanzasOrigenHelper.cs` (nuevo): `UpsertAutoAsync(...)` busca por `modulo_origen + referencia_origen + tipo`; si existe activa la actualiza, si solo existe eliminada la reactiva y actualiza, y si no existe inserta. Resuelve `responsable_nombre` desde `usuarios/personal` y evita duplicados o choque con `uq_finanzas_origen`.
- `Backend_Sub33/.../Services/FinanzasService.cs`: `CrearAutoAsync` ahora usa el helper, con fecha/referencia opcionales (`GuatemalaTime.Today` y referencia de origen por defecto). `CrearIngresoDesdeDonacionAsync` valida donación activa (`eliminado_en IS NULL`), tipo `Monetaria`, origen distinto de `Central` (`Civil` o `NULL` histórico permitido), monto `> 0` y coincidencia al centavo con el monto de la BD; usa fecha/recibo/donante de la BD y descripción por defecto `Donación {noRecibo} - {donante}`. `CrearGastoDesdeMantenimientoAsync` conserva su contrato mediante el mismo helper.

### Punto 2 - Donaciones: creación, edición, baja y reactivación
- `Backend_Sub33/.../Services/DonacionService.cs` (`CreateAsync`): `Monetaria` exige origen `Civil` y monto `> 0`, guarda `metodo_pago`/`no_comprobante`, ignora `Materiales`, no crea inventario ni libro y hace upsert de `DONACION`/`DONACIONES` dentro de la misma transacción. `Material` conserva el flujo previo de materiales, inventario Central y libro mensual, sin crear Finanzas.
- `UpdateAsync`: la rama se decide por el `tipo` real de la BD y no por `dto.Tipo`. `Monetaria` nueva exige `Civil` y monto `> 0`, ignora materiales, conserva `metodo_pago`/`no_comprobante` si llegan vacíos y sincroniza la misma transacción de Finanzas. `Monetaria` histórica (con fila en `donacion_movimientos`) actualiza solo el libro, preserva `origen_recepcion` (`NULL`/`Civil`/`Central` previo) y no crea Finanzas. `Material` conserva reversión/reaplicación de inventario, materiales y libro.
- `DeleteAsync`/`ReactivarAsync`: transaccionales; en `Monetaria` hacen soft-delete/reactivación de la transacción vinculada (`DONACIONES + donacionId + DONACION`) si existe. En históricos sin fila de Finanzas no se crea una nueva. La reactivación toma la fila eliminada más reciente para no violar el índice único parcial.
- Fechas de libro y Finanzas usan `GuatemalaTime.Today` cuando no se envía fecha.

### Punto 3 - Inventario y frontend de Adquisiciones
- `Backend_Sub33/.../DTOs/Inventario/InventarioDtos.cs`: `InventarioItemDto.CategoriaInvId` pasa a `int?`. `src/types/inventario.ts`: `InventarioItem.categoriaInvId` a `number | null`. Un `categoria_inv_id` `NULL` se devuelve como `null` en JSON, no como `0`.
- `src/app/pages/Donaciones/DonacionesPage.tsx`: `handleSave` envía `tipo: "Monetaria"` para origen Civil y `"Material"` para Central. `donacionToForm` trata `Monetaria` como Civil, usa `monto` como cantidad y `valorUnitario=0` (evita montos `0` o multiplicados al editar históricos) y conserva `materiales` para no romper la edición de registros `Material` históricos.

### Punto 4 - Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3075 módulos).
- `npm run test -- --run` -> **63/63** (10 archivos).
- Backend: `dotnet build Backend_Sub33/Backend_Sub33/Backend_Sub33.csproj --no-restore` -> **0 errores / 0 advertencias**.
- Pruebas API aisladas contra `prueba_neon` (servidor local reconstruido): alta/edición/baja/reactivación monetaria, idempotencia del endpoint automático, rechazo por monto/tipo/origen/eliminada, reactivación de Finanzas previamente eliminada sin duplicar fila, material Civil/Central sin Finanzas, legado monetario con `origen_recepcion NULL` sin Finanzas, `donacion_id=3` intacto, e inventario con `categoriaInvId: null` en POST/GET. Todas OK.
- Limpieza y baseline restaurado: `donaciones=9`, `finanzas_transacciones=17`, `donacion_movimientos=9`, `donacion_libros=3`, `inventario_items=6`, `inventario_movimientos=0`, `materiales_donacion=4`, `bitacora_acciones=68`; saldos de libros y movimientos restaurados; sin filas de prueba remanentes.
- Sin DDL ni `.md` nuevos; sin `git commit` ni `git push`.

## 2026-12-29 - Base `sub_33_slt`, ETL desde `prueba_neon` y smoke de paridad

### Alcance
Se construyó y validó una base de staging `sub_33_slt` a partir de `prueba_neon` y se ejecutó un smoke end-to-end contra el backend real usando JWT local de administrador. No se modificó `prueba_neon` ni se ejecutaron `DROP` sobre ella; no hubo `git commit` ni `git push` y no se crearon `.md` nuevos (solo se actualizaron `MAPA_SISTEMA.md` y este archivo). `appsettings.Development.json` apuntó temporalmente a `sub_33_slt` y fue revertido a `prueba_neon` al finalizar.

### Punto 1 - Paquete SQL y paridad
- `ddl_sub_33_slt.sql`: DDL de la base destino (archivo local ignorado por git mediante `*.sql`).
- `etl_prueba_neon_a_sub_33_slt.sql`: copia de datos desde `prueba_neon` respetando nulos, secuencias, FKs e índices.
- `verify_sub_33_slt.sql`: verificación de paridad mediante `dblink`, con conexión fuente recibida por `psql -v src_conn=...` sin credenciales embebidas en el SQL.
- Resultado: 56 tablas con conteos iguales, columnas críticas/nullability y reglas de integridad alineadas, `donacion_libros.saldo_final=348744.60`, `finanzas.saldo_neto=762.00`, `donacion_id=3` intacta y 0 filas `DONACION` duplicadas para esa donación.

### Punto 2 - Smoke contra backend real
- Backend ejecutado en `http://0.0.0.0:5196` con la salida compilada (`bin/Debug/net8.0/Backend_Sub33.dll`) y JWT HS256 local con rol Admin y los 54 códigos de `permisos`.
- Cobertura validada: `401` sin token, health autenticado, permisos/módulos propios, notificaciones, auditoría, inventario con `categoriaInvId: null` en POST/PUT, personal (`PATCH /estado` persiste y `PUT` ignora `estado`), vehículo que conserva `origen` al editar sin enviarlo, mantenimiento que preserva campos históricos por `COALESCE`, cupones en periodo `2099/12`, donación Civil monetaria que genera una sola transacción en Finanzas, donación Central material que crea inventario/materiales sin Finanzas, edición de `donacion_id=3` que conserva `Monetaria`/`Efectivo`/`monto` y su único movimiento sin duplicar Finanzas, y emergencias (alta con Piloto y Camillero reales, GET por id, búsqueda paginada, siguiente incidente y transición válida a `Inactivo`).
- Observación funcional: la donación Central material no generó `inventario_movimientos` porque `cat_tipos_movimiento` no tiene el código `ENTRADA` (tabla vacía también en `prueba_neon`); no se modificó el catálogo para mantener paridad exacta.

### Punto 3 - Limpieza y verificación
- Limpieza transaccional de todos los datos de prueba por marcadores/IDs, incluyendo auditoría, notificaciones, cupones/periodo `2099/12`, donaciones/materiales/finanzas/inventario/vehículos/mantenimientos/personal/emergencias, y restauración exacta de `donacion_id=3`, `donacion_movimientos` 3, `donacion_libros` y `updated_at` de periodos.
- Baseline restaurado: `bitacora_acciones=68`, `notificaciones=135`, `donaciones=9`, `finanzas_transacciones=17`, `donacion_movimientos=9`, `donacion_libros=3`, `inventario_items=6`, `inventario_movimientos=0`, `vehiculos=4`, `vehiculo_mantenimientos=3`, `emergencias_servicios=75`, `personal=13` y `materiales_donacion=4`.
- `verify_sub_33_slt.sql` re-ejecutado OK tras la limpieza.
- `npm run typecheck` OK; `npm run build` OK (3075 módulos); `npm run test -- --run` **63/63**; `dotnet build` **0 errores / 0 advertencias**. Backend detenido y `appsettings.Development.json` revertido a `prueba_neon`. Sin commit/push.

## 2026-12-29 - Ajustes quirúrgicos: Asignaciones, Inventario y Finanzas (sin folios inventados)

### Alcance
Se retiraron la acción "Reenviar" de asignaciones de vehículos, los KPIs/filtros/cálculos de "Agotados" y "Stock bajo" en Inventario y la generación/relleno automática de referencia de comprobante en Finanzas. Sin DDL ni cambios de datos (no se tocaron `prueba_neon`, `init.sql`, `equipo_unidades`, `servicio_insumos_utilizados` ni baja lógica/kardex); sin `git commit` ni `git push`; sin `.md` nuevos (solo se actualizó este archivo).

### Punto 1 - Vehículos › Asignaciones
- `AsignacionesTab.tsx`: eliminados el botón/acción `Reenviar` y la prop `onReenviar`; se limpió el import `Send`. Se conservan `Ver detalle`, `Imprimir` (solo Admin), `Registrar`, `Ver hoja` y `Eliminar`.
- `VehiculosPage.tsx`: eliminados el handler `reenviarAsignacionMantenimiento` y la prop `onReenviar`; no quedan llamadas huérfanas.
- `vehiculosService.ts`: eliminado el método `reenviarAsignacion`.
- No se modificó el endpoint backend de reenvío de vehículos ni los reenvíos de Emergencias/Personal.

### Punto 2 - Inventario (KPIs y lógica)
- `InventarioPage.tsx`: eliminadas las tarjetas `Agotados` y `Stock bajo`, el filtro `StockFilter`/chip asociado, la navegación/filtrado por `stockStatus`, el badge de estado de stock y el helper `stockStatus`; `KpiCard` quedó sin variantes de tono muertas. El grid de resumen quedó con 2 KPIs.
- `types/inventario.ts` e `inventarioService.ts`: eliminados `agotados`, `stockBajo` y `stockStatus` de tipos/parámetros.
- Backend: `InventarioDtos.cs`, `InventarioController.cs` e `InventarioService.cs` sin filtro `StockStatus` ni conteos `Agotados`/`StockBajo`; el resumen conserva totales, valor, movimientos y categorías. No se tocaron `equipo_unidades`, `servicio_insumos_utilizados` ni el flujo de baja lógica/kardex.
- Las claves de alertas globales `stock-agotado`/`stock-bajo` en notificaciones no se modificaron para no afectar otros módulos.

### Punto 3 - Finanzas (sin inventar número de recibo)
- `FinanzasService.cs`: `CrearAutoAsync` ya no usa `referenciaOrigen` como `referencia` cuando falta el comprobante; pasa el valor tal cual (nulo/vacío).
- `FinanzasOrigenHelper.cs`: normaliza `referencia` a `null` si viene vacía o solo con espacios; usa el valor normalizado en UPDATE e INSERT, conservando `uq_finanzas_origen` y la idempotencia por `modulo_origen + referencia_origen + tipo`.
- `FinanzasPage.tsx`: `No. de comprobante / servicio` ya no toma `referenciaOrigen` como respaldo; si no hay comprobante muestra `—`. `Referencia de origen` conserva su formato propio. El payload manual recorta espacios y envía `undefined` si queda vacío.
- `TransaccionModal.tsx`: revisado; no autogenera comprobante (el usuario lo ingresa o queda vacío).
- No se ejecutaron escrituras SQL ni DDL durante estos cambios; `prueba_neon` e `init.sql` permanecen intactos.

### Verificación
- `npm run typecheck` -> OK (0 errores).
- `npm run build` -> OK (`vite build`, 3075 módulos).
- `npm run test -- --run` -> **63/63** (10 archivos).
- `dotnet build Backend_Sub33/Backend_Sub33/Backend_Sub33.csproj --nologo` -> **0 errores / 0 advertencias**.
- Backend y frontend detenidos antes de compilar (puertos 5196 y 5173 libres); sin procesos colgados.
- Sin `git commit` ni `git push`; sin `.md` nuevos.
