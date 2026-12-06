using Microsoft.AspNetCore.Mvc;
using Backend_Sub33.Attributes;
using Backend_Sub33.DTOs.SolicitudesEdicion;
using Backend_Sub33.Services;

namespace Backend_Sub33.Controllers;

[ApiController]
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

        try
        {
            var solicitud = await _solicitudService.CrearAsync(
                dto.Modulo, dto.EntidadId, _currentUser.UsuarioId, dto.SolicitanteNombre, dto.Motivo);
            return Ok(solicitud);
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[ERROR SOLICITUD EDICION CREAR]: {ex.Message}");
            return StatusCode(500, new { exito = false, mensaje = "No se pudo registrar la solicitud de edición." });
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

    [HttpRequireRole("Administrador")]
    [HttpGet("pendientes")]
    public async Task<IActionResult> Pendientes()
        => Ok(await _solicitudService.ListarPendientesAsync());

    [HttpRequireRole("Administrador")]
    [HttpPost("{id:int}/aprobar")]
    public async Task<IActionResult> Aprobar(int id)
    {
        var solicitud = await _solicitudService.AprobarAsync(id, _currentUser.UsuarioId);
        if (solicitud == null) return NotFound(new { exito = false, mensaje = "Solicitud no encontrada." });
        return Ok(solicitud);
    }
}
