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
