using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using Backend_Sub33.DTOs.SolicitudesEdicion;
using Backend_Sub33.Services;

namespace Backend_Sub33.Controllers;

[ApiController]
[Authorize]
[Route("api/solicitudes-edicion")]
public class SolicitudesEdicionController : ApiControllerBase
{
    private readonly ISolicitudEdicionService _solicitudService;
    private readonly ICurrentUser _currentUser;

    public SolicitudesEdicionController(ISolicitudEdicionService solicitudService, ICurrentUser currentUser)
    {
        _solicitudService = solicitudService;
        _currentUser = currentUser;
    }

    [HttpPost]
    public async Task<IActionResult> Crear([FromBody] CrearSolicitudEdicionDto? dto)
    {
        if (dto is null) return BadRequest(new { exito = false, mensaje = "El cuerpo de la solicitud es requerido." });
        if (string.IsNullOrWhiteSpace(dto.Motivo)) return BadRequest(new { exito = false, mensaje = "El motivo es obligatorio." });
        if (string.IsNullOrWhiteSpace(dto.Modulo)) return BadRequest(new { exito = false, mensaje = "El módulo es obligatorio." });
        if (dto.EntidadId <= 0) return BadRequest(new { exito = false, mensaje = "El registro a editar es inválido." });
        if (_currentUser.UsuarioId == Guid.Empty)
            return Unauthorized(new { exito = false, mensaje = "No se pudo identificar al usuario autenticado." });

        try
        {
            var solicitud = await _solicitudService.CrearAsync(
                dto.Modulo, dto.EntidadId, _currentUser.UsuarioId, dto.SolicitanteNombre, dto.Motivo);
            return StatusCode(StatusCodes.Status201Created, solicitud);
        }
        catch (SolicitudEdicionDuplicadaException ex)
        {
            Console.WriteLine($"[SOLICITUD EDICION DUPLICADA]: {ex.Message}");
            return Conflict(new { exito = false, codigo = "SOLICITUD_DUPLICADA", mensaje = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            Console.WriteLine($"[SOLICITUD EDICION INVALIDA]: {ex.Message}");
            return BadRequest(new { exito = false, mensaje = ex.Message });
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[ERROR SOLICITUD EDICION CREAR]: {ex}");
            return StatusCode(500, new
            {
                exito = false,
                mensaje = "No se pudo registrar la solicitud de edición.",
                detalle = ex.Message,
            });
        }
    }

    [HttpGet("mias")]
    public async Task<IActionResult> MisSolicitudes()
        => Ok(await _solicitudService.ListarMiasAsync(_currentUser.UsuarioId));

    [HttpPost("consumir")]
    public async Task<IActionResult> Consumir([FromBody] ConsumirSolicitudEdicionDto? dto)
    {
        if (dto is null) return BadRequest(new { exito = false, mensaje = "El cuerpo de la solicitud es requerido." });
        var ok = await _solicitudService.ConsumirAsync(dto.Modulo, dto.EntidadId, _currentUser.UsuarioId);
        return Ok(new { exito = ok });
    }

    [HttpGet("pendientes")]
    public async Task<IActionResult> Pendientes()
    {
        if (!EsAdministrador()) return Forbid();
        return Ok(await _solicitudService.ListarPendientesAsync());
    }

    [HttpPost("{id:int}/aprobar")]
    public async Task<IActionResult> Aprobar(int id)
    {
        if (!EsAdministrador()) return Forbid();
        var solicitud = await _solicitudService.AprobarAsync(id, _currentUser.UsuarioId);
        if (solicitud == null) return NotFound(new { exito = false, mensaje = "Solicitud no encontrada." });
        return Ok(solicitud);
    }

    [HttpPost("{id:int}/rechazar")]
    public async Task<IActionResult> Rechazar(int id)
    {
        if (!EsAdministrador()) return Forbid();
        var solicitud = await _solicitudService.RechazarAsync(id, _currentUser.UsuarioId);
        if (solicitud == null) return NotFound(new { exito = false, mensaje = "Solicitud no encontrada." });
        return Ok(solicitud);
    }

    private bool EsAdministrador()
    {
        static bool EsRolAdmin(string? rol) =>
            string.Equals(rol, "Admin", StringComparison.OrdinalIgnoreCase)
            || string.Equals(rol, "Administrador", StringComparison.OrdinalIgnoreCase);

        var roles = User.Claims
            .Where(c => c.Type == ClaimTypes.Role || string.Equals(c.Type, "role", StringComparison.OrdinalIgnoreCase))
            .Select(c => c.Value);

        return roles.Any(EsRolAdmin)
            || User.IsInRole("Admin")
            || User.IsInRole("Administrador");
    }
}
