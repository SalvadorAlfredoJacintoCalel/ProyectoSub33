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
    private const int MaxPayload = 4000;

    private static readonly HashSet<string> MetodosMutantes = new(StringComparer.OrdinalIgnoreCase)
    {
        "POST", "PUT", "PATCH", "DELETE"
    };

    private static readonly HashSet<string> CamposSensibles = new(StringComparer.OrdinalIgnoreCase)
    {
        "password", "password_hash", "passwordHash", "nueva_password", "nuevaPassword",
        "contrasena", "contraseña", "token", "access_token", "accessToken",
        "refresh_token", "refreshToken", "secret", "authorization", "pin", "cookie",
        "foto_base64", "fotoBase64"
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
        SolicitudEdicionAuditoria? solicitudAuditoria = null;
        SolicitudEdicionAuditoria? solicitudAprobacion = null;
        SolicitudEdicionAuditoria? solicitudConsumo = null;
        var esEdicionEmergencia = false;
        var esAprobacionSolicitud = false;
        var esConsumoEdicion = false;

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
        var descripcionLegible = GenerarDescripcionLegible(accion, modulo, entidadId);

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
                        modulo = solicitudFinal.Modulo,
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
                        ? $"Aprobar edición de {referencia} en {ModuloLegible(solicitudFinal.Modulo)}. Solicitó: {solicitante ?? "N/D"}. Autorizó: {adminAutorizo ?? "N/D"}."
                        : $"Consumir edición de {referencia} en {ModuloLegible(solicitudFinal.Modulo)}. Solicitó: {solicitante ?? "N/D"}. Autorizó: {adminAutorizo ?? "N/D"}. Motivo: {solicitudFinal.Motivo}";

                    modulo = solicitudFinal.Modulo;
                    entidadId = solicitudFinal.EntidadId.ToString();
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
                            $"Editar emergencia {numeroIncidente} — {cambios.Count} cambio(s). " +
                            $"Solicitó: {solicitante ?? "N/D"}. Autorizó: {adminAutorizo ?? "N/D"}.";
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "No se pudo construir la auditoría detallada de la emergencia {Id}", entidadId);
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
                Modulo = modulo,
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

    private static string GenerarDescripcionLegible(string accion, string modulo, string? entidadId)
    {
        var descripcion = string.IsNullOrWhiteSpace(entidadId)
            ? $"{accion} en {modulo}"
            : $"{accion} registro {entidadId} en {modulo}";
        return descripcion;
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

    private static string ModuloLegible(string modulo) => (modulo ?? string.Empty).ToLowerInvariant() switch
    {
        "emergencias" => "Emergencias",
        "vehiculos" => "Vehículos",
        "inventario" => "Inventario",
        "finanzas" => "Finanzas",
        "donaciones" => "Donaciones",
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
            "donaciones" => $"Donación #{entidadId}",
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
