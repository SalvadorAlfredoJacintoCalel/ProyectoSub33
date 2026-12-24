using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Backend_Sub33.Attributes;
using Backend_Sub33.Common;
using Backend_Sub33.DTOs.Donacion;
using Backend_Sub33.Services;

namespace Backend_Sub33.Controllers;

[ApiController]
[Route("api/donaciones")]
[Authorize]
public class DonacionesController : ApiControllerBase
{
    private readonly IDonacionService _donacionService;

    public DonacionesController(IDonacionService donacionService)
    {
        _donacionService = donacionService;
    }

    [HttpGet]
    [HttpRequirePermission("donaciones.ver")]
    public async Task<IActionResult> GetDonaciones(
        [FromQuery] string? busqueda = null,
        [FromQuery] string? tipo = null,
        [FromQuery] string? categoria = null,
        [FromQuery] string? estado = null,
        [FromQuery] string? origen = null,
        [FromQuery] DateTime? desde = null,
        [FromQuery] DateTime? hasta = null,
        [FromQuery] bool incluirEliminados = false,
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanio = 10)
    {
        var filtros = new DonacionFiltrosDto
        {
            Busqueda = busqueda,
            Tipo = tipo,
            Categoria = categoria,
            Estado = estado,
            Origen = origen,
            Desde = desde,
            Hasta = hasta,
            IncluirEliminados = incluirEliminados,
            Pagina = pagina,
            TamanoPagina = tamanio
        };

        return Respond(await _donacionService.GetPaginadoAsync(filtros));
    }

    [HttpGet("{id:int}")]
    [HttpRequirePermission("donaciones.ver")]
    public async Task<IActionResult> GetDonacion(int id)
        => Respond(await _donacionService.GetByIdAsync(id));

    [HttpRequirePermission("donaciones.registrar")]
    [HttpPost]
    public async Task<IActionResult> CreateDonacion([FromBody] DonacionCreateDto? dto)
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
            await _donacionService.CreateAsync(dto),
            "Donación registrada correctamente.",
            StatusCodes.Status201Created);
    }

    [HttpRequirePermission("donaciones.editar")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateDonacion(int id, [FromBody] DonacionUpdateDto? dto)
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
            await _donacionService.UpdateAsync(id, dto),
            "Donación actualizada correctamente.");
    }

    [HttpRequirePermission("donaciones.cambiar-estado")]
    [HttpPatch("{id:int}/estado")]
    public async Task<IActionResult> ChangeEstado(int id, [FromBody] DonacionCambiarEstadoDto? dto)
    {
        if (dto is null || string.IsNullOrWhiteSpace(dto.Estado))
        {
            return BadRequest(ApiResponse.Fail("El estado es obligatorio."));
        }

        return Respond(
            await _donacionService.ChangeEstadoAsync(id, dto.Estado),
            "Estado actualizado correctamente.");
    }

    [HttpRequirePermission("donaciones.eliminar")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteDonacion(int id)
        => Respond(await _donacionService.DeleteAsync(id), "Donación eliminada correctamente.");

    [HttpRequirePermission("donaciones.eliminar")]
    [HttpPost("{id:int}/reactivar")]
    public async Task<IActionResult> ReactivarDonacion(int id)
        => Respond(await _donacionService.ReactivarAsync(id), "Donación reactivada correctamente.");
}
