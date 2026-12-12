using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.DependencyInjection;
using Backend_Sub33.Services;

namespace Backend_Sub33.Attributes;

public class HttpRequirePermissionAttribute : AuthorizeAttribute, IAsyncAuthorizationFilter, IAsyncResultFilter
{
    private const string BypassItemKey = "__sub33_edit_bypass";
    private readonly string _permiso;

    public HttpRequirePermissionAttribute(string permiso)
    {
        _permiso = permiso;
    }

    private sealed class BypassEdicion
    {
        public string Modulo { get; init; } = string.Empty;
        public int EntidadId { get; init; }
        public Guid UsuarioId { get; init; }
    }

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        var httpContext = context.HttpContext;
        var usuario = httpContext.User;

        if (usuario.Identity?.IsAuthenticated != true)
        {
            context.Result = new ChallengeResult();
            return;
        }

        if (usuario.Claims.Any(c => c.Type == "permiso" && c.Value == _permiso))
        {
            return;
        }

        if (!await TryAuthorizeApprovedEditAsync(context))
        {
            context.Result = new ForbidResult();
        }
    }

    private async Task<bool> TryAuthorizeApprovedEditAsync(AuthorizationFilterContext context)
    {
        var httpContext = context.HttpContext;
        if (!_permiso.EndsWith(".editar", StringComparison.OrdinalIgnoreCase)) return false;
        if (!EsMetodoDeEscritura(httpContext.Request.Method)) return false;

        var modulo = _permiso.Split('.', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault()?.ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(modulo)) return false;

        var usuarioId = ObtenerUsuarioId(httpContext.User);
        if (!usuarioId.HasValue) return false;

        var entidadId = ObtenerEntidadId(httpContext, modulo);
        if (!entidadId.HasValue || entidadId.Value <= 0) return false;

        var service = httpContext.RequestServices.GetService<ISolicitudEdicionService>();
        if (service == null) return false;

        if (!await service.TieneAprobadaVigenteAsync(modulo, entidadId.Value, usuarioId.Value))
        {
            return false;
        }

        httpContext.Items[BypassItemKey] = new BypassEdicion
        {
            Modulo = modulo,
            EntidadId = entidadId.Value,
            UsuarioId = usuarioId.Value,
        };
        return true;
    }

    private static bool EsMetodoDeEscritura(string metodo) =>
        HttpMethods.IsPost(metodo) || HttpMethods.IsPut(metodo)
        || HttpMethods.IsPatch(metodo) || HttpMethods.IsDelete(metodo);

    private static Guid? ObtenerUsuarioId(ClaimsPrincipal usuario)
    {
        var tipos = new[] { ClaimTypes.NameIdentifier, "usuario_id", "sub", "userId", "id" };
        foreach (var tipo in tipos)
        {
            var valor = usuario.FindFirst(tipo)?.Value;
            if (Guid.TryParse(valor, out var id) && id != Guid.Empty) return id;
        }

        foreach (var claim in usuario.Claims)
        {
            if (Guid.TryParse(claim.Value, out var id) && id != Guid.Empty) return id;
        }

        return null;
    }

    private static int? ObtenerEntidadId(HttpContext httpContext, string modulo)
    {
        var ruta = httpContext.Request.RouteValues;
        var preferidos = new[] { "id", $"{modulo}Id", "entidadId" };
        foreach (var clave in preferidos)
        {
            if (ruta.TryGetValue(clave, out var valor) && TryParseInt(valor, out var id)) return id;
        }

        foreach (var par in ruta)
        {
            if (par.Key.EndsWith("Id", StringComparison.OrdinalIgnoreCase)
                && TryParseInt(par.Value, out var id))
            {
                return id;
            }
        }

        if (!EsMetodoDeEscritura(httpContext.Request.Method) || !httpContext.Request.HasJsonContentType())
        {
            return null;
        }

        try
        {
            httpContext.Request.EnableBuffering();
            using var reader = new StreamReader(httpContext.Request.Body, leaveOpen: true);
            var json = reader.ReadToEnd();
            httpContext.Request.Body.Position = 0;
            if (string.IsNullOrWhiteSpace(json)) return null;

            using var document = JsonDocument.Parse(json);
            if (document.RootElement.ValueKind != JsonValueKind.Object) return null;

            var preferidas = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "id", "entidadId", $"{modulo}Id",
            };

            foreach (var propiedad in document.RootElement.EnumerateObject())
            {
                if (!preferidas.Contains(propiedad.Name)) continue;
                if (TryParseInt(propiedad.Value, out var id)) return id;
            }

            foreach (var propiedad in document.RootElement.EnumerateObject())
            {
                if (!propiedad.Name.EndsWith("Id", StringComparison.OrdinalIgnoreCase)) continue;
                if (TryParseInt(propiedad.Value, out var id)) return id;
            }
        }
        catch (JsonException)
        {
            return null;
        }

        return null;
    }

    private static bool TryParseInt(object? valor, out int id)
    {
        switch (valor)
        {
            case int entero:
                id = entero;
                return true;
            case long largo when largo > 0 && largo <= int.MaxValue:
                id = (int)largo;
                return true;
            case string texto when int.TryParse(texto, out var numeroTexto):
                id = numeroTexto;
                return true;
            case JsonElement elemento when elemento.ValueKind == JsonValueKind.Number
                && elemento.TryGetInt32(out var numero):
                id = numero;
                return true;
            case JsonElement elemento when elemento.ValueKind == JsonValueKind.String
                && int.TryParse(elemento.GetString(), out var numeroTexto):
                id = numeroTexto;
                return true;
            default:
                id = 0;
                return false;
        }
    }

    public async Task OnResultExecutionAsync(ResultExecutingContext context, ResultExecutionDelegate next)
    {
        var resultado = await next();

        if (context.HttpContext.Items[BypassItemKey] is not BypassEdicion bypass) return;
        context.HttpContext.Items.Remove(BypassItemKey);

        if (resultado.HttpContext.Response.StatusCode >= 400) return;

        var service = context.HttpContext.RequestServices.GetService<ISolicitudEdicionService>();
        if (service == null) return;

        try
        {
            await service.ConsumirAsync(bypass.Modulo, bypass.EntidadId, bypass.UsuarioId);
        }
        catch
        {
            // El cambio ya fue guardado; no se revierte la respuesta por el consumo.
        }
    }
}
