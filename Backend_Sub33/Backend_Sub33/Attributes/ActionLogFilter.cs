using System.Security.Claims;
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

        if (MetodosMutantes.Contains(method))
        {
            detallePayload = SerializarArgumentosSanitizados(context.ActionArguments);
            entidadId = ExtraerEntidadId(context);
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

        var accion = DeterminarAccion(method, path);
        var descripcionLegible = GenerarDescripcionLegible(accion, modulo, entidadId);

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

        return null;
    }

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
