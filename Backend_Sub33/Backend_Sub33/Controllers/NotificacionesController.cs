using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Backend_Sub33.Services;

namespace Backend_Sub33.Controllers;

[ApiController]
[Route("api/notificaciones")]
[Authorize]
public class NotificacionesController : ApiControllerBase
{
    private readonly INotificacionService _notificacionService;
    private readonly ICurrentUser _currentUser;

    public NotificacionesController(INotificacionService notificacionService, ICurrentUser currentUser)
    {
        _notificacionService = notificacionService;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetNotificaciones()
    {
        var resumen = await _notificacionService.ObtenerNotificacionesAsync(_currentUser.UsuarioId);
        return Ok(resumen);
    }

    [HttpPatch("{id:int}/leida")]
    public async Task<IActionResult> MarcarLeida(int id)
    {
        var ok = await _notificacionService.MarcarLeidaAsync(id, _currentUser.UsuarioId);
        return ok ? Ok(new { exito = true }) : NotFound(new { exito = false, mensaje = "Notificación no encontrada." });
    }

    [HttpPatch("leidas")]
    public async Task<IActionResult> MarcarTodasLeidas()
    {
        await _notificacionService.MarcarTodasLeidasAsync(_currentUser.UsuarioId);
        return Ok(new { exito = true });
    }
}
