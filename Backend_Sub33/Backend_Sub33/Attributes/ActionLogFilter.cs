using System.Collections;
using System.Globalization;
using System.Reflection;
using System.Security.Claims;
using System.Data.Common;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Backend_Sub33.Data;
using Backend_Sub33.Helpers;
using Dapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace Backend_Sub33.Attributes;

/// <summary>
/// Registra en <c>bitacora_acciones</c> cada petición mutante (POST/PUT/PATCH/DELETE)
/// autenticada y exitosa, para auditoría de acciones por usuario.
///
/// El detalle (payload) se obtiene de los argumentos ya enlazados por el model binder
/// (no se relee el stream del body), se serializa a JSON y se sanitiza: cualquier campo
/// sensible (contraseñas, tokens, secretos, etc.) se sustituye por <c>[REDACTADO]</c> y
/// el resultado se trunca para no inflar la bitácora.
///
/// La escritura usa una conexión propia e independiente (Dapper) para no depender
/// de la conexión compartida del <see cref="AppDbContext"/>: algunos servicios
/// Dapper la cierran/desechan al terminar, y reutilizarla aquí provocaba
/// <c>ObjectDisposedException</c>.
/// </summary>
public class ActionLogFilter : IAsyncActionFilter
{
    private const int MaxPayload = 12000;

    private static readonly HashSet<string> MetodosMutantes = new(StringComparer.OrdinalIgnoreCase)
    {
        "POST", "PUT", "PATCH", "DELETE"
    };

    private static readonly HashSet<string> CamposSensibles = new(StringComparer.OrdinalIgnoreCase)
    {
        "password", "password_hash", "passwordHash", "nueva_password", "nuevaPassword",
        "contrasena", "contraseña", "token", "access_token", "accessToken",
        "refresh_token", "refreshToken", "secret", "authorization", "pin", "cookie",
        "foto_base64", "fotoBase64", "firma_base64", "firmaBase64"
    };

    private static readonly HashSet<string> CamposCambioIgnorados = new(StringComparer.OrdinalIgnoreCase)
    {
        "created_at", "updated_at", "createdAt", "updatedAt"
    };

    private readonly AppDbContext _context;
    private readonly ILogger<ActionLogFilter> _logger;

    public ActionLogFilter(AppDbContext context, ILogger<ActionLogFilter> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var http = context.HttpContext;
        var method = http.Request.Method;

        // Se prepara el payload sanitizado antes de ejecutar la acción (los argumentos
        // ya están enlazados en este punto). Solo si se ejecuta con éxito se persiste.
        string? detallePayload = null;
        string? entidadId = null;
        string? snapshotEmergenciaAntes = null;
        string? snapshotEntidadAntes = null;
        SnapshotEntidadAuditoria? snapshotEntidadObjetivo = null;
        SolicitudEdicionAuditoria? solicitudAuditoria = null;
        SolicitudEdicionAuditoria? solicitudAprobacion = null;
        SolicitudEdicionAuditoria? solicitudConsumo = null;
        var esEdicionEmergencia = false;
        var esAprobacionSolicitud = false;
        var esConsumoEdicion = false;
        var detallePersonalizado = false;

        if (MetodosMutantes.Contains(method))
        {
            detallePayload = SerializarArgumentosSanitizados(context.ActionArguments);
            entidadId = ExtraerEntidadId(context);
        }

        var pathActual = http.Request.Path.Value ?? string.Empty;
        if (MetodosMutantes.Contains(method)
            && (method.Equals("PUT", StringComparison.OrdinalIgnoreCase)
                || method.Equals("PATCH", StringComparison.OrdinalIgnoreCase))
            && int.TryParse(entidadId, out var emergenciaId)
            && pathActual.StartsWith("/api/emergencias/", StringComparison.OrdinalIgnoreCase))
        {
            esEdicionEmergencia = true;
            try
            {
                var connectionString = _context.Database.GetConnectionString();
                if (!string.IsNullOrWhiteSpace(connectionString))
                {
                    await using var snapshotConnection = new NpgsqlConnection(connectionString);
                    await snapshotConnection.OpenAsync(http.RequestAborted);
                    snapshotEmergenciaAntes = await CapturarEmergenciaJsonAsync(snapshotConnection, emergenciaId);
                    solicitudAuditoria = await ObtenerSolicitudEdicionAsync(snapshotConnection, "emergencias", emergenciaId);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "No se pudo capturar el estado previo de la emergencia {Id}", entidadId);
            }
        }

        if (MetodosMutantes.Contains(method)
            && !pathActual.StartsWith("/api/emergencias", StringComparison.OrdinalIgnoreCase)
            && !pathActual.StartsWith("/api/solicitudes-edicion", StringComparison.OrdinalIgnoreCase)
            && !pathActual.StartsWith("/api/auth", StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(entidadId))
        {
            var objetivo = ResolverSnapshotEntidad(pathActual);
            var idValido = objetivo?.EsGuid == true
                ? Guid.TryParse(entidadId, out _)
                : long.TryParse(entidadId, out _);

            if (objetivo != null && idValido)
            {
                try
                {
                    var connectionString = _context.Database.GetConnectionString();
                    if (!string.IsNullOrWhiteSpace(connectionString))
                    {
                        await using var snapshotConnection = new NpgsqlConnection(connectionString);
                        await snapshotConnection.OpenAsync(http.RequestAborted);
                        snapshotEntidadAntes = await CapturarEntidadJsonAsync(
                            snapshotConnection, objetivo, entidadId);
                        snapshotEntidadObjetivo = snapshotEntidadAntes == null ? null : objetivo;
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "No se pudo capturar el estado previo de {Modulo} {Id}", pathActual, entidadId);
                }
            }
        }

        if (MetodosMutantes.Contains(method)
            && pathActual.StartsWith("/api/solicitudes-edicion/consumir", StringComparison.OrdinalIgnoreCase))
        {
            try
            {
                var connectionString = _context.Database.GetConnectionString();
                var moduloConsumo = ExtraerModuloObjetivo(context.ActionArguments);
                var usuarioRawConsumo = http.User?.FindFirst("usuario_id")?.Value;

                if (!string.IsNullOrWhiteSpace(connectionString)
                    && !string.IsNullOrWhiteSpace(moduloConsumo)
                    && int.TryParse(entidadId, out var entidadConsumo)
                    && Guid.TryParse(usuarioRawConsumo, out var usuarioConsumo))
                {
                    await using var consumoConnection = new NpgsqlConnection(connectionString);
                    await consumoConnection.OpenAsync(http.RequestAborted);
                    solicitudConsumo = await ObtenerSolicitudAprobadaAsync(
                        consumoConnection, moduloConsumo!, entidadConsumo, usuarioConsumo);
                    esConsumoEdicion = solicitudConsumo != null;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "No se pudo capturar la solicitud aprobada antes de consumir la edición");
            }
        }

        var executed = await next();

        if (executed.Exception != null)
        {
            return;
        }

        // No registrar accesos denegados (401/403) ni no autenticados.
        if (executed.Result is ForbidResult or ChallengeResult or UnauthorizedResult)
        {
            return;
        }

        if (!MetodosMutantes.Contains(method))
        {
            return;
        }

        var path = http.Request.Path.Value ?? string.Empty;
        if (path.StartsWith("/api/auth", StringComparison.OrdinalIgnoreCase))
        {
            // El acceso (login) se audita por separado en bitacora_accesos.
            return;
        }

        var usuarioRaw = http.User?.FindFirst("usuario_id")?.Value;
        if (!Guid.TryParse(usuarioRaw, out var usuarioId))
        {
            return;
        }

        var username = http.User?.FindFirst(ClaimTypes.Name)?.Value
            ?? http.User?.FindFirst("unique_name")?.Value;

        if (!path.StartsWith("/api/solicitudes-edicion", StringComparison.OrdinalIgnoreCase))
        {
            entidadId = ExtraerEntidadIdDeRespuesta(executed.Result, path) ?? entidadId;
        }

        var segmentos = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
        var modulo = segmentos.Length > 1 ? segmentos[1].ToLowerInvariant() : "general";

        // En el flujo de solicitudes de edición multi-módulo, la bitácora debe
        // reflejar el módulo destino (finanzas, donaciones, etc.) y no el propio
        // endpoint "solicitudes-edicion", para que la auditoría sea legible.
        if (modulo == "solicitudes-edicion")
        {
            var moduloObjetivo = ExtraerModuloObjetivo(context.ActionArguments);
            if (!string.IsNullOrWhiteSpace(moduloObjetivo))
            {
                modulo = moduloObjetivo!;
            }
        }

        var esRutaAprobacion = path.StartsWith("/api/solicitudes-edicion/", StringComparison.OrdinalIgnoreCase)
            && path.EndsWith("/aprobar", StringComparison.OrdinalIgnoreCase);

        if (MetodosMutantes.Contains(method) && esRutaAprobacion)
        {
            try
            {
                var connectionString = _context.Database.GetConnectionString();
                if (!string.IsNullOrWhiteSpace(connectionString))
                {
                    await using var solicitudConnection = new NpgsqlConnection(connectionString);
                    await solicitudConnection.OpenAsync(http.RequestAborted);

                    var idRuta = context.RouteData.Values.TryGetValue("id", out var valorId)
                        ? valorId?.ToString()
                        : null;

                    if (int.TryParse(idRuta, out var solicitudId))
                    {
                        solicitudAprobacion = await ObtenerSolicitudEdicionPorIdAsync(solicitudConnection, solicitudId);
                        if (solicitudAprobacion != null)
                        {
                            esAprobacionSolicitud = true;
                            modulo = solicitudAprobacion.Modulo;
                            entidadId = solicitudAprobacion.EntidadId.ToString();
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "No se pudo cargar la solicitud de edición para auditar {Ruta}", path);
            }
        }

        var accion = DeterminarAccion(method, path);
        var descripcionLegible = GenerarDescripcionLegible(
            accion, modulo, entidadId, path, context.ActionArguments, username);

        if ((esAprobacionSolicitud && solicitudAprobacion != null)
            || (esConsumoEdicion && solicitudConsumo != null))
        {
            try
            {
                var connectionString = _context.Database.GetConnectionString();
                if (!string.IsNullOrWhiteSpace(connectionString))
                {
                    await using var auditoriaSolicitudConnection = new NpgsqlConnection(connectionString);
                    await auditoriaSolicitudConnection.OpenAsync(http.RequestAborted);

                    var solicitudPrevia = esAprobacionSolicitud ? solicitudAprobacion! : solicitudConsumo!;
                    var solicitudFinal = await ObtenerSolicitudEdicionPorIdAsync(
                        auditoriaSolicitudConnection, solicitudPrevia.SolicitudId) ?? solicitudPrevia;

                    var usuarios = await ObtenerMapaUsuariosAsync(auditoriaSolicitudConnection);
                    var referencia = ReferenciaLegible(
                        solicitudFinal.Modulo, solicitudFinal.EntidadId, solicitudFinal.Motivo);

                    var solicitante = usuarios.TryGetValue(
                        solicitudFinal.UsuarioSolicitanteId, out var usuarioSolicitante)
                        ? usuarioSolicitante.Nombre
                        : null;

                    var adminAutorizo = solicitudFinal.AdminAprobadorId is int adminClave
                        && usuarios.TryGetValue(adminClave, out var usuarioAdmin)
                        ? usuarioAdmin.Nombre
                        : null;

                    var actor = usuarios.TryGetValue(ClaveUsuario(usuarioId), out var usuarioActor)
                        ? usuarioActor.Nombre
                        : username;

                    detallePayload = JsonSerializer.Serialize(new
                    {
                        tipo = esAprobacionSolicitud
                            ? "aprobacion-solicitud-edicion"
                            : "consumo-edicion",
                        solicitudId = solicitudFinal.SolicitudId,
                        modulo = NormalizarModuloVisible(solicitudFinal.Modulo),
                        entidadId = solicitudFinal.EntidadId,
                        referencia,
                        motivoSolicitado = solicitudFinal.Motivo,
                        solicitante,
                        adminAutorizo,
                        adminAutorizoId = solicitudFinal.AdminAprobadorId,
                        estado = solicitudFinal.Estado,
                        fechaSolicitud = solicitudFinal.FechaSolicitud,
                        fechaResolucion = solicitudFinal.FechaResolucion,
                        realizadoPor = actor,
                    });

                    if (detallePayload.Length > MaxPayload)
                    {
                        detallePayload = detallePayload[..MaxPayload];
                    }

                    descripcionLegible = esAprobacionSolicitud
                        ? $"Aprobó edición de {referencia} en {ModuloLegible(solicitudFinal.Modulo)}. Solicitó: {solicitante ?? "N/D"}. Autorizó: {adminAutorizo ?? "N/D"}."
                        : $"Consumió edición de {referencia} en {ModuloLegible(solicitudFinal.Modulo)}. Solicitó: {solicitante ?? "N/D"}. Autorizó: {adminAutorizo ?? "N/D"}. Motivo: {solicitudFinal.Motivo}";

                    modulo = solicitudFinal.Modulo;
                    entidadId = solicitudFinal.EntidadId.ToString();
                    detallePersonalizado = true;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "No se pudo auditar la solicitud de edición en {Ruta}", path);
            }
        }

        if (esEdicionEmergencia && snapshotEmergenciaAntes != null && int.TryParse(entidadId, out var idEmergencia))
        {
            try
            {
                var connectionString = _context.Database.GetConnectionString();
                if (!string.IsNullOrWhiteSpace(connectionString))
                {
                    await using var auditoriaConnection = new NpgsqlConnection(connectionString);
                    await auditoriaConnection.OpenAsync(http.RequestAborted);

                    var snapshotDespues = await CapturarEmergenciaJsonAsync(auditoriaConnection, idEmergencia);
                    if (snapshotDespues != null)
                    {
                        var cambios = CalcularCambios(snapshotEmergenciaAntes, snapshotDespues);
                        if (cambios.Count == 0)
                        {
                            return;
                        }

                        var usuarios = await ObtenerMapaUsuariosAsync(auditoriaConnection);

                        var numeroIncidente = ExtraerNumeroIncidente(snapshotDespues) ?? entidadId ?? string.Empty;
                        var solicitante = solicitudAuditoria != null
                            && usuarios.TryGetValue(solicitudAuditoria.UsuarioSolicitanteId, out var usuarioSolicitante)
                            ? usuarioSolicitante.Nombre
                            : null;

                        var adminAutorizo = solicitudAuditoria?.AdminAprobadorId is int adminClave
                            && usuarios.TryGetValue(adminClave, out var usuarioAdmin)
                            ? usuarioAdmin.Nombre
                            : null;

                        var editadoPor = usuarios.TryGetValue(ClaveUsuario(usuarioId), out var usuarioEditor)
                            ? usuarioEditor.Nombre
                            : username;

                        detallePayload = JsonSerializer.Serialize(new
                        {
                            tipo = "edicion-emergencia",
                            numeroIncidente,
                            solicitante,
                            motivoSolicitado = solicitudAuditoria?.Motivo,
                            fechaSolicitud = solicitudAuditoria?.FechaSolicitud,
                            adminAutorizo,
                            adminAutorizoId = solicitudAuditoria?.AdminAprobadorId,
                            fechaAutorizacion = solicitudAuditoria?.FechaResolucion,
                            editadoPor,
                            cambios,
                        });

                        if (detallePayload.Length > MaxPayload)
                        {
                            detallePayload = detallePayload[..MaxPayload];
                        }

                        descripcionLegible =
                            $"Editó emergencia {numeroIncidente} — {cambios.Count} cambio(s). " +
                            $"Solicitó: {solicitante ?? "N/D"}. Autorizó: {adminAutorizo ?? "N/D"}.";
                        detallePersonalizado = true;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "No se pudo construir la auditoría detallada de la emergencia {Id}", entidadId);
            }
        }

        var cambiosEntidad = new List<CambioAuditoria>();
        if (!detallePersonalizado
            && snapshotEntidadAntes != null
            && snapshotEntidadObjetivo != null
            && !string.IsNullOrWhiteSpace(entidadId))
        {
            try
            {
                var connectionString = _context.Database.GetConnectionString();
                if (!string.IsNullOrWhiteSpace(connectionString))
                {
                    await using var diffConnection = new NpgsqlConnection(connectionString);
                    await diffConnection.OpenAsync(http.RequestAborted);
                    var snapshotDespues = await CapturarEntidadJsonAsync(
                        diffConnection, snapshotEntidadObjetivo, entidadId);

                    if (snapshotDespues != null)
                    {
                        cambiosEntidad = CalcularCambios(snapshotEntidadAntes, snapshotDespues);
                        if (cambiosEntidad.Count == 0)
                        {
                            return;
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "No se pudo comparar el estado de la entidad auditada {Id}", entidadId);
            }
        }

        if (!detallePersonalizado)
        {
            descripcionLegible = GenerarDescripcionLegible(
                accion, modulo, entidadId, path, context.ActionArguments, username);
            detallePayload = ConstruirDetallePayload(
                detallePayload, accion, modulo, entidadId, username, context.ActionArguments, executed.Result);

            if (modulo == "vehiculos"
                && accion == "Asignar"
                && path.Contains("/asignaciones-mantenimiento", StringComparison.OrdinalIgnoreCase)
                && !path.Contains("/aceptar", StringComparison.OrdinalIgnoreCase))
            {
                try
                {
                    var dto = ObtenerDto(context.ActionArguments);
                    var vehiculoId = BuscarTexto(dto, "VehiculoId");
                    var pilotoId = BuscarTexto(dto, "PilotoUsuarioId");

                    if (int.TryParse(vehiculoId, out var idVehiculo)
                        && Guid.TryParse(pilotoId, out var idPiloto))
                    {
                        var connectionString = _context.Database.GetConnectionString();
                        if (!string.IsNullOrWhiteSpace(connectionString))
                        {
                            await using var resumenConnection = new NpgsqlConnection(connectionString);
                            await resumenConnection.OpenAsync(http.RequestAborted);

                            var resumen = await ObtenerResumenAsignacionRecienteAsync(
                                resumenConnection, idVehiculo, idPiloto);

                            if (resumen != null)
                            {
                                var tipo = BuscarTexto(dto, "Tipo") ?? resumen.TipoServicio ?? "programado";
                                var unidad = resumen.Unidad;
                                if (!string.IsNullOrWhiteSpace(unidad)
                                    && !unidad.StartsWith("Unidad", StringComparison.OrdinalIgnoreCase))
                                {
                                    unidad = $"Unidad {unidad}";
                                }

                                var vehiculo = string.Join(" ", new[] { resumen.Descripcion, unidad }
                                    .Where(v => !string.IsNullOrWhiteSpace(v)));
                                if (string.IsNullOrWhiteSpace(vehiculo))
                                {
                                    vehiculo = "vehículo";
                                }

                                var detallesAsignacion = new List<string>();
                                var fechaAsignacion = FormatearFechaCorta(BuscarTexto(dto, "FechaProgramada"));
                                if (!string.IsNullOrWhiteSpace(fechaAsignacion))
                                    detallesAsignacion.Add($"Fecha: {fechaAsignacion}");
                                if (!string.IsNullOrWhiteSpace(resumen.Piloto))
                                    detallesAsignacion.Add($"Piloto: {resumen.Piloto}");

                                descripcionLegible =
                                    $"Asignó mantenimiento {tipo} — {vehiculo}{FormatearDetalles(detallesAsignacion)}.";
                            }
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "No se pudo enriquecer el resumen de la asignación de mantenimiento");
                }
            }

            if (accion == "Eliminar / Baja"
                && !string.IsNullOrWhiteSpace(snapshotEntidadAntes)
                && !string.IsNullOrWhiteSpace(entidadId))
            {
                detallePayload = AgregarRegistroEliminadoAlDetalle(detallePayload, snapshotEntidadAntes);
            }

            if (cambiosEntidad.Count > 0)
            {
                detallePayload = AgregarCambiosAlDetalle(detallePayload, cambiosEntidad);
                var resumenCambios = cambiosEntidad.Count == 1
                    ? "1 campo modificado"
                    : $"{cambiosEntidad.Count} campos modificados";
                descripcionLegible =
                    $"{descripcionLegible.TrimEnd('.')} — {resumenCambios}.";
            }

            if (modulo == "emergencias"
                && int.TryParse(entidadId, out var emergenciaAuditoriaId))
            {
                try
                {
                    var connectionString = _context.Database.GetConnectionString();
                    if (!string.IsNullOrWhiteSpace(connectionString))
                    {
                        await using var resumenConnection = new NpgsqlConnection(connectionString);
                        await resumenConnection.OpenAsync(http.RequestAborted);

                        if (accion == "Asignar"
                            && path.Contains("/asignaciones", StringComparison.OrdinalIgnoreCase))
                        {
                            var asignacion = await ObtenerResumenAsignacionAsync(
                                resumenConnection, emergenciaAuditoriaId);
                            if (asignacion != null)
                            {
                                var partes = new List<string>();
                                if (!string.IsNullOrWhiteSpace(asignacion.Unidad))
                                    partes.Add($"Unidad: {asignacion.Unidad}");
                                if (!string.IsNullOrWhiteSpace(asignacion.TipoServicio))
                                    partes.Add($"Tipo: {asignacion.TipoServicio}");
                                if (!string.IsNullOrWhiteSpace(asignacion.Piloto))
                                    partes.Add($"Piloto: {asignacion.Piloto}");
                                if (!string.IsNullOrWhiteSpace(asignacion.Camillero))
                                    partes.Add($"Camillero: {asignacion.Camillero}");

                                descripcionLegible =
                                    $"Asignó servicio{FormatearDetalles(partes)}.";
                            }
                        }
                        else
                        {
                            var emergencia = await ObtenerResumenEmergenciaAsync(
                                resumenConnection, emergenciaAuditoriaId);
                            if (emergencia != null)
                            {
                                var partes = new List<string>();
                                if (!string.IsNullOrWhiteSpace(emergencia.Tipo))
                                    partes.Add($"Tipo: {emergencia.Tipo}");
                                if (!string.IsNullOrWhiteSpace(emergencia.Unidad))
                                    partes.Add($"Unidad: {emergencia.Unidad}");
                                if (!string.IsNullOrWhiteSpace(emergencia.Personal))
                                    partes.Add($"Personal: {emergencia.Personal}");
                                if (!string.IsNullOrWhiteSpace(emergencia.Paciente))
                                    partes.Add($"Paciente: {emergencia.Paciente}");

                                if (accion == "Crear" && !string.IsNullOrWhiteSpace(emergencia.Tipo))
                                {
                                    var unidad = string.IsNullOrWhiteSpace(emergencia.Unidad)
                                        ? string.Empty
                                        : $" (Unidad: {emergencia.Unidad})";
                                    descripcionLegible =
                                        $"Registró servicio {emergencia.NumeroIncidente} — {emergencia.Tipo}{unidad}.";
                                }
                                else
                                {
                                    var asignacionId = BuscarTexto(
                                        ObtenerDto(context.ActionArguments), "AsignacionId");
                                    var desdeAsignacion = string.IsNullOrWhiteSpace(asignacionId)
                                        ? string.Empty
                                        : $" desde asignación #{asignacionId}";

                                    descripcionLegible =
                                        $"{VerboAccion(accion, path)} servicio {emergencia.NumeroIncidente}{desdeAsignacion}{FormatearDetalles(partes)}.";
                                }
                            }
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "No se pudo enriquecer el resumen de emergencia {Id}", entidadId);
                }
            }
        }

        try
        {
            // Se obtiene solo la cadena de conexión del DbContext (no la conexión),
            // de modo que una conexión cerrada/desechada por un servicio no afecte
            // el registro de auditoría.
            var connectionString = _context.Database.GetConnectionString();
            if (string.IsNullOrWhiteSpace(connectionString))
            {
                _logger.LogWarning(
                    "No se registró la acción {Metodo} {Ruta}: cadena de conexión no disponible.",
                    method, path);
                return;
            }

            await using var connection = new NpgsqlConnection(connectionString);
            await connection.OpenAsync(http.RequestAborted);

            var baseParams = new
            {
                UsuarioId = usuarioId,
                UsuarioNombre = username,
                Metodo = method.ToUpperInvariant(),
                Ruta = path,
                Modulo = NormalizarModuloVisible(modulo),
                Accion = accion,
                FechaHora = GuatemalaTime.Now,
            };

            try
            {
                // INSERT enriquecido: requiere las columnas opcionales de auditoría.
                // Si aún no se aplicó la migración (docs/migracion_auditoria.sql), falla
                // y se reintenta con la inserción base para no perder el registro.
                await connection.ExecuteAsync(
                    @"INSERT INTO bitacora_acciones
                        (usuario_id, usuario_nombre, metodo, ruta, modulo, accion, fecha_hora,
                         entidad_id, descripcion_legible, detalle_payload)
                      VALUES
                        (@UsuarioId, @UsuarioNombre, @Metodo, @Ruta, @Modulo, @Accion, @FechaHora,
                         @EntidadId, @DescripcionLegible, @DetallePayload)",
                    new
                    {
                        baseParams.UsuarioId,
                        baseParams.UsuarioNombre,
                        baseParams.Metodo,
                        baseParams.Ruta,
                        baseParams.Modulo,
                        baseParams.Accion,
                        baseParams.FechaHora,
                        EntidadId = entidadId,
                        DescripcionLegible = descripcionLegible,
                        DetallePayload = detallePayload,
                    });
            }
            catch (Exception enriquecidoEx)
            {
                _logger.LogWarning(
                    "Columnas de auditoría enriquecida no disponibles; se registra la acción base. {Mensaje}",
                    enriquecidoEx.Message);

                await connection.ExecuteAsync(
                    @"INSERT INTO bitacora_acciones
                        (usuario_id, usuario_nombre, metodo, ruta, modulo, accion, fecha_hora)
                      VALUES
                        (@UsuarioId, @UsuarioNombre, @Metodo, @Ruta, @Modulo, @Accion, @FechaHora)",
                    baseParams);
            }
        }
        catch (Exception ex)
        {
            // La auditoría nunca debe romper la respuesta de la petición.
            _logger.LogError(ex, "No se pudo registrar la acción {Metodo} {Ruta}", method, path);
        }
    }

    private static string DeterminarAccion(string method, string path)
    {
        var metodo = method.ToUpperInvariant();
        var ruta = path.ToLowerInvariant();

        if (ruta.Contains("/reactivar") || ruta.Contains("/desbloquear"))
        {
            return "Reactivar";
        }

        if (ruta.Contains("/aprobar"))
        {
            return "Aprobar";
        }

        if (ruta.Contains("/asignaciones") || ruta.Contains("/asignar") || ruta.Contains("/equipo-unidades"))
        {
            return "Asignar";
        }

        if (ruta.Contains("/baja") || ruta.Contains("/desactivar"))
        {
            return "Eliminar / Baja";
        }

        if (ruta.Contains("/consumir"))
        {
            return "Editar";
        }

        return metodo switch
        {
            "POST" => "Crear",
            "PUT" => "Editar",
            "PATCH" => "Editar",
            "DELETE" => "Eliminar / Baja",
            _ => metodo
        };
    }

    private static string GenerarDescripcionLegible(
        string accion,
        string modulo,
        string? entidadId,
        string path,
        IDictionary<string, object?> argumentos,
        string? username)
    {
        var moduloLower = (modulo ?? string.Empty).ToLowerInvariant();
        var dto = ObtenerDto(argumentos);

        if (path.StartsWith("/api/solicitudes-edicion", StringComparison.OrdinalIgnoreCase)
            && !path.Contains("/aprobar", StringComparison.OrdinalIgnoreCase)
            && !path.Contains("/consumir", StringComparison.OrdinalIgnoreCase))
        {
            var referenciaSolicitud = ReferenciaLegible(
                moduloLower, int.TryParse(entidadId, out var id) ? id : 0, null);
            var motivo = BuscarTexto(dto, "Motivo");
            return $"Solicitó edición de {referenciaSolicitud} en {ModuloLegible(moduloLower)}. Motivo: {motivo ?? "No indicado"}.";
        }

        var verbo = VerboAccion(accion, path);
        var sustantivo = SustantivoEntidad(moduloLower, path);
        var referencia = ReferenciaEntidad(moduloLower, entidadId);
        var partes = new List<string>();

        switch (moduloLower)
        {
            case "donaciones" or "adquisiciones":
                var donante = BuscarTexto(dto, "Donante");
                AgregarParte(partes, "Origen", BuscarTexto(dto, "OrigenRecepcion"));
                AgregarParte(partes, "Monto", FormatearMonto(BuscarTexto(dto, "Monto")));

                var referenciaDonacion = !string.IsNullOrWhiteSpace(referencia)
                    ? referencia
                    : BuscarTexto(dto, "NoRecibo");
                var baseDonacion = string.IsNullOrWhiteSpace(referenciaDonacion)
                    ? "adquisición"
                    : $"adquisición {referenciaDonacion}";
                var sujetoDonacion = string.IsNullOrWhiteSpace(donante)
                    ? string.Empty
                    : $" — {donante.Trim()}";

                return $"{verbo} {baseDonacion}{sujetoDonacion}{FormatearDetalles(partes)}.";

            case "vehiculos":
                if (path.Contains("/asignaciones-mantenimiento", StringComparison.OrdinalIgnoreCase))
                {
                    AgregarParte(partes, "Tipo", BuscarTexto(dto, "Tipo"));
                    AgregarParte(partes, "Vehículo", BuscarTexto(dto, "VehiculoId"));
                    AgregarParte(partes, "Fecha", FormatearFechaCorta(BuscarTexto(dto, "FechaProgramada")));
                }
                else if (path.Contains("/mantenimientos", StringComparison.OrdinalIgnoreCase))
                {
                    AgregarParte(partes, "Tipo", BuscarTexto(dto, "Tipo"));
                    AgregarParte(partes, "Descripción", BuscarTexto(dto, "Descripcion"));
                    AgregarParte(partes, "Costo", FormatearMonto(BuscarTexto(dto, "Costo")));
                    AgregarParte(partes, "Vehículo", BuscarTexto(dto, "VehiculoId"));
                }
                else
                {
                    AgregarParte(partes, "Unidad", BuscarTexto(dto, "NoUnidad"));
                    AgregarParte(partes, "Marca/modelo", UnirMarcaModelo(dto));
                    AgregarParte(partes, "Placa", BuscarTexto(dto, "Placa"));
                }
                break;

            case "inventario":
                if (path.Contains("/movimientos", StringComparison.OrdinalIgnoreCase))
                {
                    AgregarParte(partes, "Ítem", BuscarTexto(dto, "ItemId"));
                    AgregarParte(partes, "Cantidad", BuscarTexto(dto, "Cantidad"));
                    AgregarParte(partes, "Motivo", BuscarTexto(dto, "Motivo"));
                }
                else if (path.Contains("/equipo-unidades", StringComparison.OrdinalIgnoreCase))
                {
                    AgregarParte(partes, "Unidad", BuscarTexto(dto, "UnidadId"));
                    AgregarParte(partes, "Ítem", BuscarTexto(dto, "ItemId"));
                    AgregarParte(partes, "Cantidad", BuscarTexto(dto, "CantidadAsignada"));
                }
                else
                {
                    AgregarParte(partes, "Nombre", BuscarTexto(dto, "Nombre"));
                    AgregarParte(partes, "Stock", BuscarTexto(dto, "StockActual"));
                    AgregarParte(partes, "Unidad", BuscarTexto(dto, "UnidadMedida"));
                }
                break;

            case "finanzas":
                AgregarParte(partes, "Tipo", BuscarTexto(dto, "Tipo"));
                AgregarParte(partes, "Monto", FormatearMonto(BuscarTexto(dto, "Monto")));
                AgregarParte(partes, "Descripción", BuscarTexto(dto, "Descripcion"));
                AgregarParte(partes, "Referencia", BuscarTexto(dto, "Referencia"));
                break;

            case "personal":
                AgregarParte(partes, "Nombre", ObtenerNombreCompleto(dto));
                AgregarParte(partes, "DPI", BuscarTexto(dto, "Dpi"));
                AgregarParte(partes, "Usuario", BuscarTexto(dto, "Username"));
                AgregarParte(partes, "Teléfono", BuscarTexto(dto, "Telefono"));
                break;

            case "emergencias":
                if (path.Contains("/asignaciones", StringComparison.OrdinalIgnoreCase))
                {
                    AgregarParte(partes, "Tipo", BuscarTexto(dto, "TipoServicio"));
                    AgregarParte(partes, "Descripción", BuscarTexto(dto, "Descripcion"));
                }
                else
                {
                    AgregarParte(partes, "Paciente", BuscarTexto(dto, "Paciente"));
                    AgregarParte(partes, "Ubicación", BuscarTexto(dto, "Ubicacion"));
                    AgregarParte(partes, "Tipo", BuscarTexto(dto, "TipoEmergenciaId"));
                    AgregarParte(partes, "Personal", ObtenerNombresPersonal(dto));
                    AgregarParte(partes, "Asignación", BuscarTexto(dto, "AsignacionId"));
                }
                break;

            case "cupones":
                AgregarParte(partes, "Descripción", BuscarTexto(dto, "Descripcion"));
                AgregarParte(partes, "Monto", FormatearMonto(BuscarTexto(dto, "Monto")));
                break;
        }

        var detalle = FormatearDetalles(partes);
        var actor = string.IsNullOrWhiteSpace(username) ? string.Empty : $" por {username}";
        return string.IsNullOrWhiteSpace(entidadId)
            ? $"{verbo} {sustantivo}{detalle}{actor}."
            : $"{verbo} {sustantivo} {referencia}{detalle}{actor}.";
    }

    private static string VerboAccion(string accion, string path) => accion switch
    {
        "Crear" when path.Contains("/solicitudes-edicion", StringComparison.OrdinalIgnoreCase) => "Solicitó",
        "Crear" => "Registró",
        "Editar" => "Editó",
        "Eliminar / Baja" when path.Contains("/baja", StringComparison.OrdinalIgnoreCase)
            || path.Contains("/desactivar", StringComparison.OrdinalIgnoreCase) => "Dio de baja",
        "Eliminar / Baja" => "Eliminó",
        "Aprobar" => "Aprobó",
        "Asignar" => "Asignó",
        "Reactivar" => "Reactivó",
        _ => accion,
    };

    private static string SustantivoEntidad(string modulo, string path)
    {
        if (modulo == "vehiculos" && path.Contains("/asignaciones-mantenimiento", StringComparison.OrdinalIgnoreCase))
            return "mantenimiento";
        if (modulo == "vehiculos" && path.Contains("/mantenimientos", StringComparison.OrdinalIgnoreCase))
            return "mantenimiento";
        if (modulo == "inventario" && path.Contains("/movimientos", StringComparison.OrdinalIgnoreCase))
            return "movimiento de inventario";
        if (modulo == "inventario" && path.Contains("/equipo-unidades", StringComparison.OrdinalIgnoreCase))
            return "equipo a unidad";

        return modulo switch
        {
            "emergencias" => "servicio",
            "vehiculos" => "vehículo",
            "inventario" => "ítem",
            "finanzas" => "transacción",
            "donaciones" => "adquisición",
            "personal" => "miembro",
            "cupones" => "cupón",
            "solicitudes-edicion" => "solicitud de edición",
            _ => "registro",
        };
    }

    private static string ReferenciaEntidad(string modulo, string? entidadId)
    {
        if (string.IsNullOrWhiteSpace(entidadId))
        {
            return string.Empty;
        }

        return modulo switch
        {
            "emergencias" => $"INC #{entidadId}",
            "vehiculos" => $"#{entidadId}",
            "inventario" => $"#{entidadId}",
            "finanzas" => $"#{entidadId}",
            "donaciones" => $"#{entidadId}",
            "personal" => $"#{entidadId}",
            "cupones" => $"#{entidadId}",
            _ => $"#{entidadId}",
        };
    }

    private static void AgregarParte(ICollection<string> partes, string etiqueta, string? valor)
    {
        if (!string.IsNullOrWhiteSpace(valor))
        {
            partes.Add($"{etiqueta}: {valor.Trim()}");
        }
    }

    private static string FormatearDetalles(IEnumerable<string?> detalles)
    {
        var visibles = detalles
            .Where(d => !string.IsNullOrWhiteSpace(d))
            .Select(d => d!.Trim())
            .ToArray();

        return visibles.Length == 0 ? string.Empty : $" ({string.Join(" · ", visibles)})";
    }

    private static string? FormatearMonto(string? valor)
    {
        if (string.IsNullOrWhiteSpace(valor))
        {
            return null;
        }

        return decimal.TryParse(valor, NumberStyles.Any, CultureInfo.InvariantCulture, out var monto)
            ? $"Q {monto.ToString("N2", CultureInfo.GetCultureInfo("es-GT"))}"
            : valor;
    }

    private static string? FormatearFechaCorta(string? valor)
    {
        if (string.IsNullOrWhiteSpace(valor))
        {
            return null;
        }

        return DateTime.TryParse(valor, CultureInfo.InvariantCulture, DateTimeStyles.None, out var fecha)
            ? fecha.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : valor;
    }

    private static string? UnirMarcaModelo(object? dto)
    {
        var marca = BuscarTexto(dto, "Marca");
        var modelo = BuscarTexto(dto, "Modelo");
        if (string.IsNullOrWhiteSpace(marca) && string.IsNullOrWhiteSpace(modelo))
        {
            return null;
        }

        return string.Join(" ", new[] { marca, modelo }.Where(v => !string.IsNullOrWhiteSpace(v)));
    }

    private static string? ObtenerNombreCompleto(object? dto)
    {
        var nombre = string.Join(" ", new[]
        {
            BuscarTexto(dto, "PrimerNombre"),
            BuscarTexto(dto, "SegundoNombre"),
            BuscarTexto(dto, "PrimerApellido"),
            BuscarTexto(dto, "SegundoApellido"),
        }.Where(v => !string.IsNullOrWhiteSpace(v)));

        return string.IsNullOrWhiteSpace(nombre) ? BuscarTexto(dto, "NombreCompleto") : nombre;
    }

    private static string? ObtenerNombresPersonal(object? dto)
    {
        if (dto is null)
        {
            return null;
        }

        var prop = dto.GetType().GetProperty(
            "PersonalAsignado",
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
        if (prop?.GetValue(dto) is not IEnumerable personal)
        {
            return null;
        }

        var nombres = new List<string>();
        foreach (var item in personal)
        {
            var nombre = BuscarTexto(item, "NombrePersonal");
            if (string.IsNullOrWhiteSpace(nombre))
            {
                continue;
            }

            var rol = BuscarTexto(item, "RolEnServicio");
            nombres.Add(string.IsNullOrWhiteSpace(rol) ? nombre : $"{nombre} ({rol})");
        }

        return nombres.Count == 0 ? null : string.Join(", ", nombres);
    }

    private static object? ObtenerDto(IDictionary<string, object?> argumentos)
    {
        if (argumentos.TryGetValue("dto", out var dto) && dto is not null)
        {
            return dto;
        }

        return argumentos.Values.FirstOrDefault(valor => valor is not null && !EsTipoSimple(valor.GetType()));
    }

    private static string? BuscarTexto(object? valor, string nombre, int profundidad = 0)
    {
        if (valor is null || profundidad > 5)
        {
            return null;
        }

        var tipo = valor.GetType();
        if (EsTipoSimple(tipo))
        {
            return null;
        }

        if (valor is IEnumerable enumerable)
        {
            foreach (var item in enumerable)
            {
                var encontrado = BuscarTexto(item, nombre, profundidad + 1);
                if (!string.IsNullOrWhiteSpace(encontrado))
                {
                    return encontrado;
                }
            }

            return null;
        }

        var prop = tipo.GetProperty(
            nombre,
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
        if (prop is not null && prop.GetIndexParameters().Length == 0)
        {
            var encontrado = prop.GetValue(valor);
            if (encontrado is not null && (encontrado is not IEnumerable || encontrado is string))
            {
                return Convert.ToString(encontrado, CultureInfo.InvariantCulture)?.Trim();
            }
        }

        foreach (var propiedad in tipo.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if (propiedad.GetIndexParameters().Length > 0 || EsTipoSimple(propiedad.PropertyType))
            {
                continue;
            }

            var encontrado = BuscarTexto(propiedad.GetValue(valor), nombre, profundidad + 1);
            if (!string.IsNullOrWhiteSpace(encontrado))
            {
                return encontrado;
            }
        }

        return null;
    }

    private static bool EsTipoSimple(Type tipo)
    {
        var subyacente = Nullable.GetUnderlyingType(tipo) ?? tipo;
        return subyacente.IsPrimitive
            || subyacente.IsEnum
            || subyacente == typeof(string)
            || subyacente == typeof(Guid)
            || subyacente == typeof(DateTime)
            || subyacente == typeof(DateTimeOffset)
            || subyacente == typeof(TimeSpan)
            || subyacente == typeof(decimal);
    }

    private static string? ConstruirDetallePayload(
        string? detalleBase,
        string accion,
        string modulo,
        string? entidadId,
        string? username,
        IDictionary<string, object?> argumentos,
        IActionResult? resultado)
    {
        JsonObject detalle;
        try
        {
            detalle = string.IsNullOrWhiteSpace(detalleBase)
                ? new JsonObject()
                : JsonNode.Parse(detalleBase) as JsonObject ?? new JsonObject();
        }
        catch
        {
            detalle = new JsonObject();
        }

        detalle["accion"] = accion;
        detalle["modulo"] = NormalizarModuloVisible(modulo);
        detalle["entidadId"] = entidadId;

        if (!string.IsNullOrWhiteSpace(username))
        {
            detalle["realizadoPor"] = username;
        }

        var asignacionId = BuscarTexto(ObtenerDto(argumentos), "AsignacionId");
        if (!string.IsNullOrWhiteSpace(asignacionId))
        {
            detalle["asignacionId"] = asignacionId;
        }

        var respuesta = SerializarResultadoSanitizado(resultado);
        if (respuesta != null)
        {
            detalle["resultado"] = respuesta;
        }

        var json = detalle.ToJsonString();
        return json.Length > MaxPayload ? json[..MaxPayload] : json;
    }

    private static JsonNode? SerializarResultadoSanitizado(IActionResult? resultado)
    {
        if (resultado is not ObjectResult objectResult || objectResult.Value is null)
        {
            return null;
        }

        try
        {
            var json = JsonSerializer.Serialize(objectResult.Value);
            var node = JsonNode.Parse(json);
            SanitizarNodo(node);
            return node;
        }
        catch
        {
            return null;
        }
    }

    private static string? ExtraerEntidadIdDeRespuesta(IActionResult? resultado, string path)
    {
        if (resultado is not ObjectResult objectResult || objectResult.Value is null)
        {
            return null;
        }

        try
        {
            var node = JsonNode.Parse(JsonSerializer.Serialize(objectResult.Value));
            var claves = path.Contains("/asignaciones", StringComparison.OrdinalIgnoreCase)
                && !path.Contains("/mantenimientos", StringComparison.OrdinalIgnoreCase)
                ? new[] { "id", "asignacionId" }
                : path.Contains("/mantenimientos", StringComparison.OrdinalIgnoreCase)
                    ? new[] { "mantenimientoId", "id" }
                    : new[]
                    {
                        "servicioId", "donacionId", "transaccionId", "personalId",
                        "itemId", "movimientoId", "equipoUnidadId", "vehiculoId",
                        "id", "entidadId"
                    };

            return BuscarIdEnNodo(node, claves);
        }
        catch
        {
            return null;
        }
    }

    private static string? BuscarIdEnNodo(JsonNode? node, string[] claves, int profundidad = 0)
    {
        if (node is null || profundidad > 4)
        {
            return null;
        }

        if (node is JsonObject objeto)
        {
            foreach (var clave in claves)
            {
                if (TryGetPropiedad(objeto, clave, out var valor) && valor is JsonValue)
                {
                    var texto = valor.ToString();
                    if (!string.IsNullOrWhiteSpace(texto)
                        && !string.Equals(texto, "null", StringComparison.OrdinalIgnoreCase))
                    {
                        return texto;
                    }
                }
            }

            foreach (var contenedor in new[] { "data", "resultado", "value" })
            {
                if (TryGetPropiedad(objeto, contenedor, out var hijo))
                {
                    var id = BuscarIdEnNodo(hijo, claves, profundidad + 1);
                    if (!string.IsNullOrWhiteSpace(id))
                    {
                        return id;
                    }
                }
            }
        }
        else if (node is JsonArray arreglo)
        {
            foreach (var item in arreglo)
            {
                var id = BuscarIdEnNodo(item, claves, profundidad + 1);
                if (!string.IsNullOrWhiteSpace(id))
                {
                    return id;
                }
            }
        }

        return null;
    }

    private static bool TryGetPropiedad(JsonObject objeto, string nombre, out JsonNode? valor)
    {
        foreach (var propiedad in objeto)
        {
            if (string.Equals(propiedad.Key, nombre, StringComparison.OrdinalIgnoreCase))
            {
                valor = propiedad.Value;
                return true;
            }
        }

        valor = null;
        return false;
    }

    private static Task<EmergenciaResumenAuditoria?> ObtenerResumenEmergenciaAsync(
        DbConnection connection, int servicioId)
    {
        const string sql = @"
            SELECT e.numero_incidente AS NumeroIncidente,
                   COALESCE(NULLIF(TRIM(v.no_unidad), ''),
                            NULLIF(TRIM(v.codigo), ''),
                            NULLIF(TRIM(CONCAT_WS(' ', v.marca, v.modelo)), ''),
                            NULLIF(TRIM(cu.codigo_unidad), '')) AS Unidad,
                   COALESCE(t.tipo, '') AS Tipo,
                   COALESCE((
                       SELECT string_agg(
                           CONCAT(spa.nombre_personal, ' - ', COALESCE(crs.nombre, 'Sin rol')),
                           ', ' ORDER BY spa.nombre_personal)
                       FROM servicio_personal_asignado spa
                       LEFT JOIN cat_roles_servicio crs ON crs.rol_servicio_id = spa.rol_servicio_id
                       WHERE spa.servicio_id = e.servicio_id
                   ), '') AS Personal,
                   COALESCE(e.paciente, '') AS Paciente
            FROM emergencias_servicios e
            LEFT JOIN vehiculos v ON v.vehiculo_id = e.vehiculo_id
            LEFT JOIN cat_unidades cu ON cu.unidad_id = e.unidad_asignada_id
            LEFT JOIN cat_tipos_emergencia t ON t.tipo_emergencia_id = e.tipo_emergencia_id
            WHERE e.servicio_id = @Id";

        return connection.QueryFirstOrDefaultAsync<EmergenciaResumenAuditoria>(
            sql, new { Id = servicioId });
    }

    private static Task<AsignacionResumenAuditoria?> ObtenerResumenAsignacionAsync(
        DbConnection connection, int asignacionId)
    {
        const string sql = @"
            SELECT COALESCE(NULLIF(TRIM(v.no_unidad), ''),
                            NULLIF(TRIM(v.codigo), ''),
                            NULLIF(TRIM(CONCAT_WS(' ', v.marca, v.modelo)), '')) AS Unidad,
                   a.tipo_servicio AS TipoServicio,
                   COALESCE(NULLIF(TRIM(CONCAT_WS(' ', pp.primer_nombre, pp.segundo_nombre, pp.primer_apellido, pp.segundo_apellido)), ''), pu.username) AS Piloto,
                   COALESCE(NULLIF(TRIM(CONCAT_WS(' ', cp.primer_nombre, cp.segundo_nombre, cp.primer_apellido, cp.segundo_apellido)), ''), cu.username) AS Camillero
            FROM asignaciones_emergencias a
            JOIN vehiculos v ON v.vehiculo_id = a.vehiculo_id
            JOIN usuarios pu ON pu.usuario_id = a.piloto_usuario_id
            LEFT JOIN personal pp ON pp.personal_id = pu.personal_id
            JOIN usuarios cu ON cu.usuario_id = a.camillero_usuario_id
            LEFT JOIN personal cp ON cp.personal_id = cu.personal_id
            WHERE a.id = @Id";

        return connection.QueryFirstOrDefaultAsync<AsignacionResumenAuditoria>(
            sql, new { Id = asignacionId });
    }

    private static Task<AsignacionResumenAuditoria?> ObtenerResumenAsignacionRecienteAsync(
        DbConnection connection, int vehiculoId, Guid pilotoId)
    {
        const string sql = @"
            SELECT COALESCE(NULLIF(TRIM(CONCAT_WS(' ', v.marca, v.modelo)), ''), '') AS Descripcion,
                   COALESCE(NULLIF(TRIM(v.no_unidad), ''),
                            NULLIF(TRIM(v.codigo), '')) AS Unidad,
                   a.tipo_servicio AS TipoServicio,
                   COALESCE(NULLIF(TRIM(CONCAT_WS(' ', pp.primer_nombre, pp.segundo_nombre, pp.primer_apellido, pp.segundo_apellido)), ''), pu.username) AS Piloto
            FROM asignaciones_mantenimiento a
            JOIN vehiculos v ON v.vehiculo_id = a.vehiculo_id
            JOIN usuarios pu ON pu.usuario_id = a.piloto_usuario_id
            LEFT JOIN personal pp ON pp.personal_id = pu.personal_id
            WHERE a.vehiculo_id = @VehiculoId
              AND a.piloto_usuario_id = @PilotoId
            ORDER BY a.asignacion_id DESC
            LIMIT 1";

        return connection.QueryFirstOrDefaultAsync<AsignacionResumenAuditoria>(
            sql, new { VehiculoId = vehiculoId, PilotoId = pilotoId });
    }

    private static string? ExtraerModuloObjetivo(IDictionary<string, object?> argumentos)
    {
        // Extrae la propiedad "Modulo" de los DTOs de solicitud de edición
        // (CrearSolicitudEdicionDto / ConsumirSolicitudEdicionDto) sin acoplarse
        // a los tipos concretos.
        foreach (var valor in argumentos.Values)
        {
            if (valor is null)
            {
                continue;
            }

            var prop = valor.GetType().GetProperty(
                "Modulo",
                System.Reflection.BindingFlags.Public |
                System.Reflection.BindingFlags.Instance |
                System.Reflection.BindingFlags.IgnoreCase);
            if (prop is not null && prop.PropertyType == typeof(string))
            {
                var modulo = prop.GetValue(valor) as string;
                if (!string.IsNullOrWhiteSpace(modulo))
                {
                    return modulo.Trim().ToLowerInvariant();
                }
            }
        }

        return null;
    }

    private static string? ExtraerEntidadId(ActionExecutingContext context)
    {
        // Preferimos el id de ruta (clave "id") y luego cualquier argumento cuyo nombre
        // termine en "Id".
        if (context.RouteData.Values.TryGetValue("id", out var idRuta) && idRuta != null)
        {
            return idRuta.ToString();
        }

        foreach (var kv in context.ActionArguments)
        {
            if (kv.Value is null)
            {
                continue;
            }

            var key = kv.Key;
            if (key.Equals("id", StringComparison.OrdinalIgnoreCase) ||
                key.EndsWith("Id", StringComparison.OrdinalIgnoreCase))
            {
                if (kv.Value is Guid or int or long or short or string)
                {
                    return kv.Value.ToString();
                }
            }
        }

        // DTOs como CrearSolicitudEdicionDto exponen la propiedad EntidadId dentro
        // del cuerpo (la clave del argumento es "dto", no termina en "Id").
        foreach (var kv in context.ActionArguments)
        {
            if (kv.Value is null)
            {
                continue;
            }

            var prop = kv.Value.GetType().GetProperty(
                "EntidadId",
                System.Reflection.BindingFlags.Public |
                System.Reflection.BindingFlags.Instance |
                System.Reflection.BindingFlags.IgnoreCase);
            if (prop is not null)
            {
                var valor = prop.GetValue(kv.Value);
                if (valor is Guid or int or long or short or string)
                {
                    return valor.ToString();
                }
            }
        }

        return null;
    }

    private static SnapshotEntidadAuditoria? ResolverSnapshotEntidad(string path)
    {
        var segmentos = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (segmentos.Length < 3
            || !segmentos[0].Equals("api", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        var modulo = segmentos[1].ToLowerInvariant();
        var recurso = segmentos[2].ToLowerInvariant();

        switch (modulo)
        {
            case "donaciones":
                return long.TryParse(recurso, out _)
                    ? new SnapshotEntidadAuditoria("donaciones", "donacion_id")
                    : null;

            case "finanzas":
                return long.TryParse(recurso, out _)
                    ? new SnapshotEntidadAuditoria("finanzas_transacciones", "transaccion_id")
                    : null;

            case "inventario":
                if (recurso == "items" && segmentos.Length >= 4 && long.TryParse(segmentos[3], out _))
                    return new SnapshotEntidadAuditoria("inventario_items", "item_id");
                if (recurso == "movimientos" && segmentos.Length >= 4 && long.TryParse(segmentos[3], out _))
                    return new SnapshotEntidadAuditoria("inventario_movimientos", "movimiento_id");
                return null;

            case "vehiculos":
                if (recurso == "mantenimientos" && segmentos.Length >= 4 && long.TryParse(segmentos[3], out _))
                    return new SnapshotEntidadAuditoria("vehiculo_mantenimientos", "mantenimiento_id");
                if (recurso == "asignaciones-mantenimiento" && segmentos.Length >= 4 && long.TryParse(segmentos[3], out _))
                    return new SnapshotEntidadAuditoria("asignaciones_mantenimiento", "asignacion_id");
                if (recurso == "cupones" && segmentos.Length >= 4 && long.TryParse(segmentos[3], out _))
                    return new SnapshotEntidadAuditoria("vehiculo_cupones", "registro_id");
                if (long.TryParse(recurso, out _))
                {
                    if (segmentos.Length == 3)
                        return new SnapshotEntidadAuditoria("vehiculos", "vehiculo_id");
                    if (segmentos.Length == 4
                        && (segmentos[3].Equals("estado", StringComparison.OrdinalIgnoreCase)
                            || segmentos[3].Equals("estado-operativo", StringComparison.OrdinalIgnoreCase)))
                        return new SnapshotEntidadAuditoria("vehiculos", "vehiculo_id");
                }
                return null;

            case "personal":
                return segmentos.Length == 3 && Guid.TryParse(recurso, out _)
                    ? new SnapshotEntidadAuditoria("personal", "personal_id", true)
                    : null;

            default:
                return null;
        }
    }

    private static Task<string?> CapturarEntidadJsonAsync(
        DbConnection connection, SnapshotEntidadAuditoria objetivo, string entidadId)
    {
        var filtro = objetivo.EsGuid
            ? $"t.{objetivo.Clave} = @Id::uuid"
            : $"t.{objetivo.Clave} = @Id";

        var sql = $"SELECT to_jsonb(t)::text FROM {objetivo.Tabla} t WHERE {filtro}";
        object parametro = objetivo.EsGuid
            ? entidadId
            : long.Parse(entidadId, CultureInfo.InvariantCulture);

        return connection.QueryFirstOrDefaultAsync<string>(sql, new { Id = parametro });
    }

    private static string? AgregarCambiosAlDetalle(
        string? detalleBase, IReadOnlyCollection<CambioAuditoria> cambios)
    {
        JsonObject detalle;
        try
        {
            detalle = string.IsNullOrWhiteSpace(detalleBase)
                ? new JsonObject()
                : JsonNode.Parse(detalleBase) as JsonObject ?? new JsonObject();
        }
        catch
        {
            detalle = new JsonObject();
        }

        detalle["cambios"] = JsonSerializer.SerializeToNode(cambios);
        var json = detalle.ToJsonString();
        return json.Length > MaxPayload ? json[..MaxPayload] : json;
    }

    private static string? AgregarRegistroEliminadoAlDetalle(string? detalleBase, string snapshotAntes)
    {
        JsonObject detalle;
        try
        {
            detalle = string.IsNullOrWhiteSpace(detalleBase)
                ? new JsonObject()
                : JsonNode.Parse(detalleBase) as JsonObject ?? new JsonObject();
        }
        catch
        {
            detalle = new JsonObject();
        }

        try
        {
            var registro = JsonNode.Parse(snapshotAntes);
            if (registro != null)
            {
                SanitizarNodo(registro);
                detalle["registroEliminado"] = registro;
            }
        }
        catch
        {
            return detalleBase;
        }

        var json = detalle.ToJsonString();
        return json.Length > MaxPayload ? json[..MaxPayload] : json;
    }

    private static bool EsCambioIgnorado(string clave)
    {
        var simple = clave;
        var punto = simple.LastIndexOf('.');
        if (punto >= 0)
        {
            simple = simple[(punto + 1)..];
        }

        var corchete = simple.IndexOf('[');
        if (corchete >= 0)
        {
            simple = simple[..corchete];
        }

        return CamposCambioIgnorados.Contains(simple) || CamposSensibles.Contains(simple);
    }

    private static Task<string?> CapturarEmergenciaJsonAsync(DbConnection connection, int emergenciaId)
    {
        const string sql = @"
            SELECT jsonb_build_object(
                'servicio', to_jsonb(e),
                'personal', COALESCE((
                    SELECT jsonb_agg(to_jsonb(p))
                    FROM servicio_personal_asignado p
                    WHERE p.servicio_id = e.servicio_id
                ), '[]'::jsonb),
                'asistencias', COALESCE((
                    SELECT jsonb_agg(to_jsonb(a))
                    FROM servicio_tipos_asistencia a
                    WHERE a.servicio_id = e.servicio_id
                ), '[]'::jsonb),
                'signos_vitales', COALESCE((
                    SELECT jsonb_agg(to_jsonb(v))
                    FROM signos_vitales_paciente v
                    WHERE v.servicio_id = e.servicio_id
                ), '[]'::jsonb),
                'insumos', COALESCE((
                    SELECT jsonb_agg(to_jsonb(i))
                    FROM servicio_insumos_utilizados i
                    WHERE i.servicio_id = e.servicio_id
                ), '[]'::jsonb)
            )::text
            FROM emergencias_servicios e
            WHERE e.servicio_id = @Id";

        return connection.QueryFirstOrDefaultAsync<string>(sql, new { Id = emergenciaId });
    }

    private static Task<SolicitudEdicionAuditoria?> ObtenerSolicitudEdicionAsync(
        DbConnection connection, string modulo, int registroId)
    {
        const string sql = @"
            SELECT id AS SolicitudId,
                   modulo AS Modulo,
                   registro_id AS EntidadId,
                   motivo AS Motivo,
                   estado AS Estado,
                   COALESCE(usuario_solicitante_id, 0) AS UsuarioSolicitanteId,
                   admin_aprobador_id AS AdminAprobadorId,
                   fecha_solicitud AS FechaSolicitud,
                   fecha_resolucion AS FechaResolucion
            FROM solicitudes_edicion
            WHERE modulo = @Modulo AND registro_id = @RegistroId
              AND LOWER(estado) = 'aprobada'
            ORDER BY id DESC
            LIMIT 1";

        return connection.QueryFirstOrDefaultAsync<SolicitudEdicionAuditoria>(
            sql, new { Modulo = modulo, RegistroId = registroId });
    }

    private static Task<SolicitudEdicionAuditoria?> ObtenerSolicitudEdicionPorIdAsync(
        DbConnection connection, int solicitudId)
    {
        const string sql = @"
            SELECT id AS SolicitudId,
                   modulo AS Modulo,
                   registro_id AS EntidadId,
                   motivo AS Motivo,
                   estado AS Estado,
                   COALESCE(usuario_solicitante_id, 0) AS UsuarioSolicitanteId,
                   admin_aprobador_id AS AdminAprobadorId,
                   fecha_solicitud AS FechaSolicitud,
                   fecha_resolucion AS FechaResolucion
            FROM solicitudes_edicion
            WHERE id = @Id";

        return connection.QueryFirstOrDefaultAsync<SolicitudEdicionAuditoria>(
            sql, new { Id = solicitudId });
    }

    private static Task<SolicitudEdicionAuditoria?> ObtenerSolicitudAprobadaAsync(
        DbConnection connection, string modulo, int registroId, Guid solicitanteId)
    {
        const string sql = @"
            SELECT id AS SolicitudId,
                   modulo AS Modulo,
                   registro_id AS EntidadId,
                   motivo AS Motivo,
                   estado AS Estado,
                   COALESCE(usuario_solicitante_id, 0) AS UsuarioSolicitanteId,
                   admin_aprobador_id AS AdminAprobadorId,
                   fecha_solicitud AS FechaSolicitud,
                   fecha_resolucion AS FechaResolucion
            FROM solicitudes_edicion
            WHERE modulo = @Modulo AND registro_id = @RegistroId
              AND usuario_solicitante_id = @SolicitanteClave
              AND LOWER(estado) = 'aprobada'
            ORDER BY id DESC
            LIMIT 1";

        return connection.QueryFirstOrDefaultAsync<SolicitudEdicionAuditoria>(
            sql, new { Modulo = modulo, RegistroId = registroId, SolicitanteClave = ClaveUsuario(solicitanteId) });
    }

    private static async Task<Dictionary<int, UsuarioAuditoria>> ObtenerMapaUsuariosAsync(DbConnection connection)
    {
        const string sql = @"
            SELECT u.usuario_id AS UsuarioId,
                   u.nombre_usuario AS Username,
                   COALESCE(NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido)), ''), u.nombre_usuario) AS Nombre
            FROM usuarios u
            LEFT JOIN personal p ON p.personal_id = u.personal_id";

        var rows = await connection.QueryAsync<UsuarioAuditoria>(sql);

        return rows
            .GroupBy(r => ClaveUsuario(r.UsuarioId))
            .ToDictionary(g => g.Key, g => g.First());
    }

    private static int ClaveUsuario(Guid usuarioId)
        => BitConverter.ToInt32(usuarioId.ToByteArray(), 0);

    private static string NormalizarModuloVisible(string modulo)
        => (modulo ?? string.Empty).Trim().ToLowerInvariant() is "donaciones" or "adquisiciones"
            ? "Adquisiciones"
            : modulo ?? string.Empty;

    private static string ModuloLegible(string modulo) => (modulo ?? string.Empty).ToLowerInvariant() switch
    {
        "emergencias" => "Emergencias",
        "vehiculos" => "Vehículos",
        "inventario" => "Inventario",
        "finanzas" => "Finanzas",
        "donaciones" or "adquisiciones" => "Adquisiciones",
        "personal" => "Personal",
        "cupones" => "Cupones",
        _ => modulo ?? string.Empty,
    };

    private static string ReferenciaLegible(string modulo, int entidadId, string? motivo)
    {
        if (!string.IsNullOrWhiteSpace(motivo))
        {
            var texto = motivo.TrimStart();
            if (texto.StartsWith('['))
            {
                var fin = texto.IndexOf(']');
                if (fin > 1)
                {
                    var referencia = texto[1..fin].Trim();
                    if (referencia.Length > 0) return referencia;
                }
            }
        }

        return (modulo ?? string.Empty).ToLowerInvariant() switch
        {
            "emergencias" => $"INC #{entidadId}",
            "cupones" => $"Cupón #{entidadId}",
            "vehiculos" => $"Vehículo #{entidadId}",
            "inventario" => $"Ítem #{entidadId}",
            "finanzas" => $"Transacción #{entidadId}",
            "donaciones" or "adquisiciones" => $"Adquisición #{entidadId}",
            "personal" => $"Miembro #{entidadId}",
            _ => $"Registro #{entidadId}",
        };
    }

    private static string? ExtraerNumeroIncidente(string json)
    {
        try
        {
            var node = JsonNode.Parse(json);
            return node?["servicio"]?["numero_incidente"]?.ToString();
        }
        catch
        {
            return null;
        }
    }

    private static List<CambioAuditoria> CalcularCambios(string antesJson, string despuesJson)
    {
        var antes = AplanarJson(antesJson);
        var despues = AplanarJson(despuesJson);
        var cambios = new List<CambioAuditoria>();

        foreach (var clave in antes.Keys.Union(despues.Keys).OrderBy(k => k, StringComparer.Ordinal))
        {
            if (EsCambioIgnorado(clave))
            {
                continue;
            }

            antes.TryGetValue(clave, out var valorAntes);
            despues.TryGetValue(clave, out var valorDespues);

            if (!string.Equals(valorAntes, valorDespues, StringComparison.Ordinal))
            {
                cambios.Add(new CambioAuditoria(clave, valorAntes, valorDespues));
            }
        }

        return cambios;
    }

    private static Dictionary<string, string?> AplanarJson(string json)
    {
        var valores = new Dictionary<string, string?>(StringComparer.Ordinal);
        try
        {
            AplanarNodo(JsonNode.Parse(json), string.Empty, valores);
        }
        catch
        {
        }

        return valores;
    }

    private static void AplanarNodo(JsonNode? nodo, string prefijo, IDictionary<string, string?> acumulador)
    {
        switch (nodo)
        {
            case JsonObject objeto:
                foreach (var propiedad in objeto)
                {
                    var clave = string.IsNullOrEmpty(prefijo) ? propiedad.Key : $"{prefijo}.{propiedad.Key}";
                    if (propiedad.Value is JsonObject or JsonArray)
                    {
                        AplanarNodo(propiedad.Value, clave, acumulador);
                    }
                    else
                    {
                        acumulador[clave] = propiedad.Value?.ToString();
                    }
                }
                break;

            case JsonArray arreglo:
                for (var i = 0; i < arreglo.Count; i++)
                {
                    var clave = $"{prefijo}[{i}]";
                    if (arreglo[i] is JsonObject or JsonArray)
                    {
                        AplanarNodo(arreglo[i], clave, acumulador);
                    }
                    else
                    {
                        acumulador[clave] = arreglo[i]?.ToString();
                    }
                }
                break;

            default:
                acumulador[prefijo] = nodo?.ToString();
                break;
        }
    }

    private sealed class EmergenciaResumenAuditoria
    {
        public string NumeroIncidente { get; set; } = string.Empty;
        public string? Unidad { get; set; }
        public string? Tipo { get; set; }
        public string? Personal { get; set; }
        public string? Paciente { get; set; }
    }

    private sealed class AsignacionResumenAuditoria
    {
        public string? Descripcion { get; set; }
        public string? Unidad { get; set; }
        public string? TipoServicio { get; set; }
        public string? Piloto { get; set; }
        public string? Camillero { get; set; }
    }

    private sealed class SolicitudEdicionAuditoria
    {
        public int SolicitudId { get; set; }
        public string Modulo { get; set; } = string.Empty;
        public int EntidadId { get; set; }
        public string? Motivo { get; set; }
        public string Estado { get; set; } = string.Empty;
        public int UsuarioSolicitanteId { get; set; }
        public int? AdminAprobadorId { get; set; }
        public DateTime? FechaSolicitud { get; set; }
        public DateTime? FechaResolucion { get; set; }
    }

    private sealed class UsuarioAuditoria
    {
        public Guid UsuarioId { get; set; }
        public string? Username { get; set; }
        public string? Nombre { get; set; }
    }

    private sealed record CambioAuditoria(string campo, string? antes, string? despues);

    private sealed record SnapshotEntidadAuditoria(string Tabla, string Clave, bool EsGuid = false);

    private static string? SerializarArgumentosSanitizados(IDictionary<string, object?> argumentos)
    {
        if (argumentos is null || argumentos.Count == 0)
        {
            return null;
        }

        try
        {
            var json = JsonSerializer.Serialize(argumentos);
            var node = JsonNode.Parse(json);
            if (node is null)
            {
                return null;
            }

            SanitizarNodo(node);

            var resultado = node.ToJsonString();
            return resultado.Length > MaxPayload ? resultado.Substring(0, MaxPayload) : resultado;
        }
        catch
        {
            return null;
        }
    }

    private static void SanitizarNodo(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject objeto:
                foreach (var prop in objeto.ToList())
                {
                    if (CamposSensibles.Contains(prop.Key))
                    {
                        objeto[prop.Key] = "[REDACTADO]";
                    }
                    else
                    {
                        SanitizarNodo(prop.Value);
                    }
                }
                break;

            case JsonArray arreglo:
                foreach (var item in arreglo)
                {
                    SanitizarNodo(item);
                }
                break;
        }
    }
}
