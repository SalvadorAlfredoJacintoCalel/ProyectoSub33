using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Backend_Sub33.Attributes;
using Backend_Sub33.Data;
using Backend_Sub33.DTOs;
using Backend_Sub33.Exceptions;
using Backend_Sub33.Services;

namespace Backend_Sub33.Controllers
{
    [ApiController]
    [Route("api/emergencias")]
    [Authorize]
    public class EmergenciasController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IEmergenciaService _emergenciaService;
        private readonly ICurrentUser _currentUser;

        public EmergenciasController(AppDbContext context, IEmergenciaService emergenciaService, ICurrentUser currentUser)
        {
            _context = context;
            _emergenciaService = emergenciaService;
            _currentUser = currentUser;
        }

        [HttpRequirePermission("emergencias.crear")]
        [HttpPost]
        public async Task<IActionResult> Registrar([FromBody] EmergenciaCreateDto? dto)
        {
            if (dto is null)
            {
                return BadRequest(new { exito = false, mensaje = "Datos de emergencia inválidos." });
            }

            try
            {
                var creada = await _emergenciaService.CrearEmergenciaAsync(dto);

                return Ok(new
                {
                    exito = true,
                    mensaje = "Emergencia registrada exitosamente.",
                    servicioId = creada.ServicioId,
                    numeroIncidente = creada.NumeroIncidente
                });
            }
            catch (ReglaNegocioException ex)
            {
                return BadRequest(new { exito = false, codigo = ex.Codigo, mensaje = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { exito = false, codigo = "REGLA_NEGOCIO", mensaje = ex.Message });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[ERROR EMERGENCIAS]: {ex.Message}");
                if (ex.InnerException != null)
                    Console.WriteLine($"[INNER ERROR]: {ex.InnerException.Message}");

                var esDesarrollo =
                    string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Development",
                        StringComparison.OrdinalIgnoreCase);

                return StatusCode(500, new
                {
                    exito = false,
                    codigo = "ERROR_INTERNO",
                    mensaje = "No se pudo registrar la emergencia. Intenta de nuevo; si el problema continúa, contacta al administrador.",
                    detalle = esDesarrollo ? ex.InnerException?.Message ?? ex.Message : null
                });
            }
        }

        [HttpGet]
        [HttpRequirePermission("emergencias.ver")]
        public async Task<IActionResult> Listar([FromQuery] string? busqueda = null, [FromQuery] string? unidad = null,
            [FromQuery] string? tipo = null, [FromQuery] string? piloto = null,
            [FromQuery] Guid? formuladoPorId = null,
            [FromQuery] DateTime? desde = null, [FromQuery] DateTime? hasta = null,
            [FromQuery] string? estado = null, [FromQuery] int pagina = 1, [FromQuery] int tamanoPagina = 10)
        {
            var filtros = new EmergenciaFiltrosDto
            {
                Busqueda = busqueda,
                Unidad = unidad,
                Tipo = tipo,
                Piloto = piloto,
                FormuladoPorId = formuladoPorId,
                Desde = desde,
                Hasta = hasta,
                Estado = estado,
                Pagina = Math.Max(1, pagina),
                TamanoPagina = Math.Clamp(tamanoPagina, 1, 100)
            };

            try
            {
                var resultado = await _emergenciaService.ListarEmergenciasAsync(filtros);
                return Ok(resultado);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[ERROR EMERGENCIAS LIST]: {ex.Message}");
                return StatusCode(500, new { exito = false, mensaje = $"Error al obtener emergencias: {ex.Message}" });
            }
        }

        [HttpGet("{id:int}")]
        [HttpRequirePermission("emergencias.ver")]
        public async Task<IActionResult> ObtenerPorId(int id)
        {
            try
            {
                var emergencia = await _emergenciaService.ObtenerEmergenciaPorIdAsync(id);
                if (emergencia == null)
                {
                    return NotFound(new { exito = false, mensaje = "Emergencia no encontrada." });
                }

                return Ok(emergencia);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[ERROR EMERGENCIAS GET]: {ex.Message}");
                return StatusCode(500, new { exito = false, mensaje = $"Error al obtener emergencia: {ex.Message}" });
            }
        }

        [HttpRequirePermission("emergencias.editar")]
        [HttpPut("{id:int}")]
        public async Task<IActionResult> Actualizar(int id, [FromBody] EmergenciaUpdateDto? dto)
        {
            if (dto is null)
            {
                return BadRequest(new { exito = false, mensaje = "Datos de emergencia inválidos." });
            }

            if (!ModelState.IsValid)
            {
                var errores = ModelState.Values
                    .SelectMany(v => v.Errors)
                    .Select(e => e.ErrorMessage)
                    .Where(m => !string.IsNullOrWhiteSpace(m))
                    .ToList();
                return BadRequest(new { exito = false, mensaje = errores.FirstOrDefault() ?? "La solicitud contiene datos inválidos.", errores });
            }

            try
            {
                var actualizada = await _emergenciaService.ActualizarEmergenciaAsync(id, dto);
                if (actualizada == null)
                {
                    return NotFound(new { exito = false, mensaje = "Emergencia no encontrada." });
                }

                return Ok(actualizada);
            }
            catch (ReglaNegocioException ex)
            {
                return BadRequest(new { exito = false, codigo = ex.Codigo, mensaje = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { exito = false, codigo = "REGLA_NEGOCIO", mensaje = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { exito = false, codigo = "SIN_PERMISO", mensaje = ex.Message });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[ERROR EMERGENCIAS PUT]: {ex.Message}");
                return StatusCode(500, new
                {
                    exito = false,
                    codigo = "ERROR_INTERNO",
                    mensaje = "No se pudo actualizar la emergencia. Intenta de nuevo; si persiste, contacta al administrador."
                });
            }
        }

        [HttpRequirePermission("emergencias.cambiar-estado")]
        [HttpPatch("{id:int}/estado")]
        public async Task<IActionResult> CambiarEstado(int id, [FromBody] CambiarEstadoDto? dto)
        {
            if (dto is null || string.IsNullOrWhiteSpace(dto.Estado))
            {
                return BadRequest(new { exito = false, mensaje = "El estado es obligatorio." });
            }

            var estado = dto.Estado;
            if (estado != "En proceso" && estado != "Terminado" && estado != "Inactivo")
            {
                return BadRequest(new { exito = false, mensaje = "El estado debe ser 'En proceso', 'Terminado' o 'Inactivo'." });
            }

            try
            {
                var afectado = await _emergenciaService.CambiarEstadoAsync(id, estado);
                if (!afectado)
                {
                    return NotFound(new { exito = false, mensaje = "Emergencia no encontrada." });
                }

                return Ok(new { exito = true, mensaje = "Estado actualizado correctamente.", estado });
            }
            catch (ReglaNegocioException ex)
            {
                return BadRequest(new { exito = false, codigo = ex.Codigo, mensaje = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { exito = false, codigo = "REGLA_NEGOCIO", mensaje = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { exito = false, codigo = "SIN_PERMISO", mensaje = ex.Message });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[ERROR EMERGENCIAS PATCH]: {ex.Message}");
                return StatusCode(500, new
                {
                    exito = false,
                    codigo = "ERROR_INTERNO",
                    mensaje = "No se pudo cambiar el estado. Intenta de nuevo; si persiste, contacta al administrador."
                });
            }
        }

        [HttpGet("siguiente-incidente")]
        [HttpRequirePermission("emergencias.ver")]
        public async Task<IActionResult> ObtenerSiguienteIncidente()
        {
            try
            {
                var siguienteCodigo = await _emergenciaService.ObtenerSiguienteIncidenteAsync();
                return Ok(new { numeroIncidente = siguienteCodigo });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[ERROR EMERGENCIAS SIGUIENTE]: {ex.Message}");
                return StatusCode(500, new { exito = false, mensaje = $"Error al obtener el siguiente incidente: {ex.Message}" });
            }
        }

        [Authorize]
        [HttpPost("asignaciones")]
        public async Task<IActionResult> CrearAsignacion([FromBody] AsignacionEmergenciaCreateDto? dto)
        {
            if (!EsAdministrador()) return Forbid();
            if (dto == null) return BadRequest(new { exito = false, mensaje = "Datos de asignación inválidos." });

            try
            {
                var asignacion = await _emergenciaService.CrearAsignacionAsync(dto, _currentUser.UsuarioId);
                return StatusCode(StatusCodes.Status201Created, asignacion);
            }
            catch (ReglaNegocioException ex)
            {
                return BadRequest(new { exito = false, codigo = ex.Codigo, mensaje = ex.Message });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[ERROR ASIGNACION EMERGENCIA]: {ex}");
                return StatusCode(500, new { exito = false, mensaje = "No se pudo registrar la asignación." });
            }
        }

        [Authorize]
        [HttpGet("asignaciones")]
        public async Task<IActionResult> ListarAsignaciones()
            => Ok(await _emergenciaService.ListarAsignacionesAsync());

        [Authorize]
        [HttpGet("asignaciones/mias")]
        public async Task<IActionResult> MisAsignaciones()
            => Ok(await _emergenciaService.ListarMisAsignacionesAsync(_currentUser.UsuarioId));

        [Authorize]
        [HttpPost("asignaciones/{id:int}/reenviar")]
        public async Task<IActionResult> ReenviarAsignacion(int id)
        {
            if (!EsAdministrador()) return Forbid();
            try
            {
                await _emergenciaService.ReenviarAsignacionAsync(id);
                return Ok(new { exito = true, mensaje = "Asignación reenviada y notificada al piloto y camillero." });
            }
            catch (ReglaNegocioException ex)
            {
                return BadRequest(new { exito = false, codigo = ex.Codigo, mensaje = ex.Message });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[ERROR REENVIAR ASIGNACION EMERGENCIA]: {ex}");
                return StatusCode(500, new { exito = false, mensaje = "No se pudo reenviar la asignación." });
            }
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
}
