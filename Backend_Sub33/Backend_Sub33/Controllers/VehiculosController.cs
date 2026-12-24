using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Backend_Sub33.Attributes;
using Backend_Sub33.DTOs.Vehiculos;
using Backend_Sub33.Services;

namespace Backend_Sub33.Controllers;

[ApiController]
[Route("api/vehiculos")]
[Authorize]
public class VehiculosController : ApiControllerBase
{
    private readonly IVehiculoService _vehiculoService;

    public VehiculosController(IVehiculoService vehiculoService)
    {
        _vehiculoService = vehiculoService;
    }

    [HttpGet]
    [HttpRequirePermission("vehiculos.ver")]
    public async Task<IActionResult> GetVehiculos(
        [FromQuery] string? busqueda = null,
        [FromQuery] int? tipoId = null,
        [FromQuery] string? estadoOperativo = null,
        [FromQuery] string? origen = null,
        [FromQuery] string? estado = null,
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanio = 10)
    {
        var filtros = new VehiculoFiltrosDto
        {
            Busqueda = busqueda,
            TipoId = tipoId,
            EstadoOperativo = estadoOperativo,
            Origen = origen,
            Estado = estado,
            Pagina = pagina,
            TamanoPagina = tamanio
        };

        return Respond(await _vehiculoService.GetPaginadoAsync(filtros));
    }

    [HttpGet("resumen")]
    [HttpRequirePermission("vehiculos.ver")]
    public async Task<IActionResult> GetResumen()
        => Respond(await _vehiculoService.GetResumenAsync());

    [HttpGet("alertas")]
    [HttpRequirePermission("vehiculos.ver")]
    public async Task<IActionResult> GetAlertas()
    {
        try
        {
            var alertas = await _vehiculoService.GetAlertasMantenimientoAsync();
            return Ok(alertas);
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[ERROR VEHICULOS ALERTAS]: {ex.Message}");
            return StatusCode(500, new { exito = false, mensaje = "No se pudieron cargar las alertas de mantenimiento." });
        }
    }

    [HttpGet("{id:int}")]
    [HttpRequirePermission("vehiculos.ver")]
    public async Task<IActionResult> GetVehiculo(int id)
        => Respond(await _vehiculoService.GetByIdAsync(id));

    [HttpRequirePermission("vehiculos.crear")]
    [HttpPost]
    public async Task<IActionResult> CreateVehiculo([FromBody] VehiculoCreateDto? dto)
    {
        if (dto is null)
        {
            return BadRequest("El cuerpo de la solicitud es requerido.");
        }

        if (!ModelState.IsValid)
        {
            return InvalidModel(ModelState);
        }

        return Respond(
            await _vehiculoService.CreateAsync(dto),
            "Vehículo registrado correctamente.",
            StatusCodes.Status201Created);
    }

    [HttpRequirePermission("vehiculos.editar")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateVehiculo(int id, [FromBody] VehiculoUpdateDto? dto)
    {
        if (dto is null)
        {
            return BadRequest("El cuerpo de la solicitud es requerido.");
        }

        if (!ModelState.IsValid)
        {
            return InvalidModel(ModelState);
        }

        return Respond(await _vehiculoService.UpdateAsync(id, dto), "Vehículo actualizado correctamente.");
    }

    [HttpRequirePermission("vehiculos.cambiar-estado")]
    [HttpPatch("{id:int}/estado")]
    public async Task<IActionResult> ChangeEstado(int id, [FromBody] VehiculoEstadoDto? dto)
        => dto is null
            ? BadRequest("El cuerpo de la solicitud es requerido.")
            : Respond(await _vehiculoService.ChangeEstadoAsync(id, dto.Estado), "Estado actualizado correctamente.");

    [HttpPatch("{id:int}/estado-operativo")]
    public async Task<IActionResult> ChangeEstadoOperativo(int id, [FromBody] VehiculoEstadoOperativoDto? dto)
        => dto is null
            ? BadRequest("El cuerpo de la solicitud es requerido.")
            : Respond(
                await _vehiculoService.ChangeEstadoOperativoAsync(id, dto.EstadoOperativo),
                "Estado operativo actualizado correctamente.");

    [HttpRequirePermission("vehiculos.eliminar")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteVehiculo(int id)
        => Respond(await _vehiculoService.DeleteAsync(id), "Vehículo desactivado correctamente.");

    // ── Mantenimientos ───────────────────────────────────────────────────────
    [HttpGet("{id:int}/mantenimientos")]
    [HttpRequirePermission("vehiculos.ver")]
    public async Task<IActionResult> GetMantenimientos(int id, [FromQuery] bool incluirEliminados = false)
        => Respond(await _vehiculoService.GetMantenimientosAsync(id, incluirEliminados));

    [Authorize]
    [HttpGet("asignaciones-mantenimiento")]
    [HttpRequirePermission("vehiculos.ver")]
    public async Task<IActionResult> GetAsignaciones()
        => Respond(await _vehiculoService.GetAsignacionesAsync());

    [HttpGet("asignaciones-mantenimiento/{id:int}")]
    [HttpRequirePermission("vehiculos.ver")]
    public async Task<IActionResult> GetAsignacion(int id)
        => Respond(await _vehiculoService.GetAsignacionAsync(id));

    [HttpPost("asignaciones-mantenimiento/{id:int}/aceptar")]
    public async Task<IActionResult> AceptarAsignacion(int id)
        => Respond(await _vehiculoService.AceptarAsignacionAsync(id), "Tarea aceptada correctamente.");

    [HttpRequirePermission("vehiculos.mantenimientos.crear")]
    [HttpRequireRole("Administrador")]
    [HttpPost("asignaciones-mantenimiento/{id:int}/reenviar")]
    public async Task<IActionResult> ReenviarAsignacion(int id)
        => Respond(await _vehiculoService.ReenviarAsignacionAsync(id), "Asignación reenviada y notificada al piloto.");

    [HttpRequirePermission("vehiculos.mantenimientos.eliminar")]
    [HttpRequireRole("Administrador")]
    [HttpDelete("asignaciones-mantenimiento/{id:int}")]
    public async Task<IActionResult> EliminarAsignacion(int id)
        => Respond(await _vehiculoService.EliminarAsignacionAsync(id), "Asignación eliminada permanentemente.");

    [HttpRequirePermission("vehiculos.mantenimientos.crear")]
    [HttpRequireRole("Administrador")]
    [HttpPost("asignaciones-mantenimiento")]
    public async Task<IActionResult> AsignarMantenimiento([FromBody] AsignarMantenimientoDto? dto)
    {
        if (dto is null)
        {
            return BadRequest("El cuerpo de la solicitud es requerido.");
        }

        if (!ModelState.IsValid)
        {
            return InvalidModel(ModelState);
        }

        return Respond(
            await _vehiculoService.AsignarMantenimientoAsync(dto),
            "Mantenimiento asignado y notificado al piloto.");
    }

    [HttpRequirePermission("vehiculos.mantenimientos.crear")]
    [HttpPost("{id:int}/mantenimientos")]
    public async Task<IActionResult> CreateMantenimiento(int id, [FromBody] VehiculoMantenimientoCreateDto? dto)
    {
        if (dto is null)
        {
            return BadRequest("El cuerpo de la solicitud es requerido.");
        }

        if (!ModelState.IsValid)
        {
            return InvalidModel(ModelState);
        }

        return Respond(
            await _vehiculoService.CreateMantenimientoAsync(id, dto),
            "Mantenimiento registrado correctamente.",
            StatusCodes.Status201Created);
    }

    [HttpRequirePermission("vehiculos.mantenimientos.editar")]
    [HttpPut("mantenimientos/{id:int}")]
    public async Task<IActionResult> UpdateMantenimiento(int id, [FromBody] VehiculoMantenimientoCreateDto? dto)
    {
        if (dto is null)
        {
            return BadRequest("El cuerpo de la solicitud es requerido.");
        }

        if (!ModelState.IsValid)
        {
            return InvalidModel(ModelState);
        }

        return Respond(
            await _vehiculoService.UpdateMantenimientoAsync(id, dto),
            "Mantenimiento actualizado correctamente.");
    }

    [HttpPost("mantenimientos/{id:int}/finalizar")]
    public async Task<IActionResult> FinalizarMantenimiento(int id)
        => Respond(
            await _vehiculoService.FinalizarMantenimientoAsync(id),
            "Mantenimiento finalizado y unidad liberada correctamente.");

    [HttpRequirePermission("vehiculos.mantenimientos.eliminar")]
    [HttpRequireRole("Administrador")]
    [HttpDelete("mantenimientos/{id:int}")]
    public async Task<IActionResult> DeleteMantenimiento(int id)
        => Respond(await _vehiculoService.DeleteMantenimientoAsync(id), "Mantenimiento eliminado correctamente.");

    [HttpRequirePermission("vehiculos.mantenimientos.eliminar")]
    [HttpRequireRole("Administrador")]
    [HttpPost("mantenimientos/{id:int}/reactivar")]
    public async Task<IActionResult> ReactivarMantenimiento(int id)
        => Respond(await _vehiculoService.ReactivarMantenimientoAsync(id), "Mantenimiento reactivado correctamente.");
}
