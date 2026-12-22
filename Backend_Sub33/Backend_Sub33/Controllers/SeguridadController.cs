using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Dapper;
using System.Data;
using System.Security.Claims;
using Backend_Sub33.Attributes;
using Backend_Sub33.Data;
using Backend_Sub33.DTOs.Seguridad;
using Backend_Sub33.Models;
using Backend_Sub33.Models.Entities;

namespace Backend_Sub33.Controllers;

[ApiController]
[Route("api/seguridad")]
public class SeguridadController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly ILogger<SeguridadController> _logger;

    public SeguridadController(AppDbContext context, ILogger<SeguridadController> logger)
    {
        _context = context;
        _logger = logger;
    }

    // Registra de forma idempotente el permiso granular de Actas Administrativas
    // (módulo Personal) y lo asigna por defecto al rol Admin principal.
    private async Task AsegurarPermisoActasAsync()
    {
        const string codigo = "personal.actas";
        try
        {
            var personalModulo = await _context.CatModulos
                .FirstOrDefaultAsync(m => m.CodigoModulo == "personal" || m.NombreModulo == "Personal");
            if (personalModulo == null) return;

            var permiso = await _context.Permisos.FirstOrDefaultAsync(p => p.Codigo == codigo);
            if (permiso == null)
            {
                permiso = new Permiso
                {
                    Codigo = codigo,
                    Nombre = "Gestión de Actas Administrativas",
                    Descripcion = "Gestión de Actas Administrativas",
                    ModuloId = personalModulo.ModuloId,
                    CreatedAt = DateTime.UtcNow
                };
                _context.Permisos.Add(permiso);
                await _context.SaveChangesAsync();
            }

            var adminRol = await _context.Roles.FirstOrDefaultAsync(r => r.Nombre == "Admin");
            if (adminRol != null)
            {
                var existe = await _context.RolPermisos
                    .AnyAsync(rp => rp.RolId == adminRol.RolId && rp.PermisoId == permiso.PermisoId);
                if (!existe)
                {
                    _context.RolPermisos.Add(new RolPermiso { RolId = adminRol.RolId, PermisoId = permiso.PermisoId });
                    await _context.SaveChangesAsync();
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error al asegurar el permiso personal.actas");
        }
    }

    // El rol Admin conserva acceso total. Se revisan tanto el claim mapeado por
    // JwtBearer (ClaimTypes.Role) como variantes "role"/"roles" por robustez.
    private bool EsAdmin()
    {
        if (User.IsInRole("Admin")) return true;
        return User.Claims.Any(c =>
            (c.Type == ClaimTypes.Role || c.Type == "role" || c.Type == "roles") &&
            string.Equals(c.Value, "Admin", StringComparison.OrdinalIgnoreCase));
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  MÓDULOS — visibilidad de los módulos en el menú (sidebar)
    // ═══════════════════════════════════════════════════════════════════════

    // ── Módulos asignados al usuario autenticado (para filtrar sidebar) ─────────
    [Authorize]
    [HttpGet("modulos/mios")]
    public async Task<IActionResult> MisModulos()
    {
        var usuarioIdClaim = User.FindFirst("usuario_id")?.Value;
        if (string.IsNullOrEmpty(usuarioIdClaim) || !Guid.TryParse(usuarioIdClaim, out var usuarioId))
        {
            return Unauthorized(new { mensaje = "Usuario no autenticado" });
        }

        // Admin conserva acceso total a todos los módulos.
        if (EsAdmin())
        {
            var todos = await _context.CatModulos
                .AsNoTracking()
                .Select(m => m.CodigoModulo)
                .ToListAsync();
            return Ok(todos.Where(m => !string.IsNullOrWhiteSpace(m)).Distinct(StringComparer.OrdinalIgnoreCase).ToList());
        }

        // Arquitectura 100% por usuario: los módulos visibles de un usuario no Admin
        // provienen EXCLUSIVAMENTE de usuario_permisos. No se mezcla ni se hereda
        // nada desde rol_permisos / rol_modulos. Sin permisos asignados => sin módulos.
        var modulosPorPermisosUsuario = await _context.UsuarioPermisos
            .Where(up => up.UsuarioId == usuarioId)
            .Select(up => up.Permiso.Modulo.CodigoModulo)
            .Distinct()
            .ToListAsync();

        return Ok(modulosPorPermisosUsuario
            .Where(m => !string.IsNullOrWhiteSpace(m))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList());
    }

    // ── Listar módulos por usuario (incluye flag de asignado) ─────────────────
    [HttpRequireRole("Admin")]
    [HttpGet("modulos/usuario/{usuarioId:guid}")]
    public async Task<IActionResult> ListarModulosUsuario(Guid usuarioId)
    {
        try
        {
            var modulos = await _context.CatModulos
                .AsNoTracking()
                .OrderBy(m => m.ModuloId)
                .ToListAsync();

            var asignados = await _context.UsuarioModulos
                .Where(um => um.UsuarioId == usuarioId)
                .Select(um => um.ModuloId)
                .ToListAsync();

            var asignadosSet = asignados.ToHashSet();

            var resultado = modulos.Select(m => new
            {
                moduloId = m.ModuloId,
                codigo = m.CodigoModulo,
                nombre = m.NombreModulo,
                descripcion = m.Descripcion,
                asignado = asignadosSet.Contains(m.ModuloId)
            });

            return Ok(resultado);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { mensaje = "Error al obtener los módulos", detalle = ex.Message });
        }
    }

    // ── Asignar módulos a un usuario (reemplaza sus módulos explícitos) ────────
    [HttpRequireRole("Admin")]
    [HttpPost("modulos/usuario/asignar")]
    public async Task<IActionResult> AsignarModulosUsuario([FromBody] AsignarModuloUsuarioDto? dto)
    {
        if (dto is null || dto.UsuarioId == Guid.Empty)
        {
            return BadRequest(new { mensaje = "El usuario es obligatorio" });
        }

        try
        {
            var usuarioExiste = await _context.Usuarios.AnyAsync(u => u.UsuarioId == dto.UsuarioId);
            if (!usuarioExiste)
            {
                return NotFound(new { mensaje = "El usuario no existe" });
            }

            var existentes = await _context.UsuarioModulos
                .Where(um => um.UsuarioId == dto.UsuarioId)
                .ToListAsync();
            _context.UsuarioModulos.RemoveRange(existentes);

            foreach (var moduloId in (dto.ModuloIds ?? new List<int>()).Distinct())
            {
                _context.UsuarioModulos.Add(new UsuarioModulo { UsuarioId = dto.UsuarioId, ModuloId = moduloId });
            }

            await _context.SaveChangesAsync();

            return Ok(new { mensaje = "Módulos asignados correctamente" });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { mensaje = "Error al asignar los módulos", detalle = ex.Message });
        }
    }

    // ── Listar módulos por rol (incluye flag de asignado) ───────────────────────
    [HttpRequireRole("Admin")]
    [HttpGet("modulos/listar/{rolId:int}")]
    public async Task<IActionResult> ListarModulos(int rolId)
    {
        try
        {
            var modulos = await _context.CatModulos
                .AsNoTracking()
                .OrderBy(m => m.ModuloId)
                .ToListAsync();

            var asignados = await _context.RolModulos
                .Where(rm => rm.RolId == rolId)
                .Select(rm => rm.ModuloId)
                .ToListAsync();

            var asignadosSet = asignados.ToHashSet();

            var resultado = modulos.Select(m => new
            {
                moduloId = m.ModuloId,
                codigo = m.CodigoModulo,
                nombre = m.NombreModulo,
                descripcion = m.Descripcion,
                asignado = asignadosSet.Contains(m.ModuloId)
            });

            return Ok(resultado);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { mensaje = "Error al obtener los módulos", detalle = ex.Message });
        }
    }

    // ── Asignar módulos a un rol ────────────────────────────────────────────────
    [HttpRequireRole("Admin")]
    [HttpPost("modulos/asignar")]
    public async Task<IActionResult> AsignarModulos([FromBody] AsignarModuloDto? dto)
    {
        if (dto is null || dto.RolId <= 0)
        {
            return BadRequest(new { mensaje = "El rol es obligatorio" });
        }

        try
        {
            var rolExiste = await _context.Roles.AnyAsync(r => r.RolId == dto.RolId);
            if (!rolExiste)
            {
                return NotFound(new { mensaje = "El rol no existe" });
            }

            var existentes = await _context.RolModulos
                .Where(rm => rm.RolId == dto.RolId)
                .ToListAsync();
            _context.RolModulos.RemoveRange(existentes);

            foreach (var moduloId in (dto.ModuloIds ?? new List<int>()).Distinct())
            {
                _context.RolModulos.Add(new RolModulo { RolId = dto.RolId, ModuloId = moduloId });
            }

            await _context.SaveChangesAsync();

            return Ok(new { mensaje = "Módulos asignados correctamente" });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { mensaje = "Error al asignar los módulos", detalle = ex.Message });
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    //  PERMISOS — acciones granulares por módulo
    // ═══════════════════════════════════════════════════════════════════════

    // ── Permisos efectivos del usuario autenticado ─────────────────────────────
    [Authorize]
    [HttpGet("permisos/mios")]
    public async Task<IActionResult> MisPermisos()
    {
        var usuarioIdClaim = User.FindFirst("usuario_id")?.Value;
        if (string.IsNullOrEmpty(usuarioIdClaim) || !Guid.TryParse(usuarioIdClaim, out var usuarioId))
        {
            return Unauthorized(new { mensaje = "Usuario no autenticado" });
        }

        // Admin conserva acceso total: devuelve todos los permisos del catálogo.
        if (EsAdmin())
        {
            var todos = await _context.Permisos
                .AsNoTracking()
                .Select(p => p.Codigo)
                .ToListAsync();
            return Ok(todos);
        }

        // Arquitectura 100% por usuario: los permisos efectivos de un usuario no Admin
        // provienen EXCLUSIVAMENTE de usuario_permisos. Sin herencia desde el rol;
        // si no tiene permisos asignados, no recibe ninguno.
        var permisosUsuario = await _context.UsuarioPermisos
            .Where(up => up.UsuarioId == usuarioId)
            .Select(up => up.Permiso.Codigo)
            .Distinct()
            .ToListAsync();

        return Ok(permisosUsuario
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .ToList());
    }

    // ── Listar permisos de un rol (con flag de asignado) ───────────────────────
    [HttpRequireRole("Admin")]
    [HttpGet("permisos/listar/{rolId:int}")]
    public async Task<IActionResult> ListarPermisos(int rolId)
    {
        try
        {
            await AsegurarPermisoActasAsync();
            var permisos = await _context.Permisos
                .AsNoTracking()
                .Include(p => p.Modulo)
                .OrderBy(p => p.ModuloId)
                .ThenBy(p => p.PermisoId)
                .ToListAsync();

            var asignados = await _context.RolPermisos
                .Where(rp => rp.RolId == rolId)
                .Select(rp => rp.PermisoId)
                .ToListAsync();

            var asignadosSet = asignados.ToHashSet();

            var resultado = permisos.Select(p => new
            {
                permisoId = p.PermisoId,
                moduloId = p.ModuloId,
                moduloCodigo = p.Modulo.CodigoModulo,
                moduloNombre = p.Modulo.NombreModulo,
                codigo = p.Codigo,
                nombre = p.Nombre,
                descripcion = p.Descripcion ?? string.Empty,
                asignado = asignadosSet.Contains(p.PermisoId)
            });

            return Ok(resultado);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { mensaje = "Error al obtener los permisos", detalle = ex.Message });
        }
    }

    // ── Asignar permisos a un rol (reemplaza los del rol) ─────────────────────
    [HttpRequireRole("Admin")]
    [HttpPost("permisos/asignar")]
    public async Task<IActionResult> AsignarPermisos([FromBody] AsignarPermisoDto? dto)
    {
        if (dto is null || dto.RolId <= 0)
        {
            return BadRequest(new { mensaje = "El rol es obligatorio" });
        }

        try
        {
            var rolExiste = await _context.Roles.AnyAsync(r => r.RolId == dto.RolId);
            if (!rolExiste)
            {
                return NotFound(new { mensaje = "El rol no existe" });
            }

            var existentes = await _context.RolPermisos
                .Where(rp => rp.RolId == dto.RolId)
                .ToListAsync();
            _context.RolPermisos.RemoveRange(existentes);

            var nuevosIds = (dto.PermisoIds ?? new List<int>()).Distinct().ToList();
            foreach (var permisoId in nuevosIds)
            {
                _context.RolPermisos.Add(new RolPermiso { RolId = dto.RolId, PermisoId = permisoId });
            }

            // Guarda exactamente los permisos marcados para el rol. No modifica las
            // selecciones individuales de los usuarios (usuario_permisos).
            await _context.SaveChangesAsync();

            return Ok(new { mensaje = "Permisos asignados correctamente" });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { mensaje = "Error al asignar los permisos", detalle = ex.Message });
        }
    }

    // ── Listar permisos efectivos de un usuario (con flag de asignado) ──────────
    [HttpRequireRole("Admin")]
    [HttpGet("permisos/usuario/{usuarioId:guid}")]
    public async Task<IActionResult> ListarPermisosUsuario(Guid usuarioId)
    {
        try
        {
            await AsegurarPermisoActasAsync();
            var usuarioExiste = await _context.Usuarios.AnyAsync(u => u.UsuarioId == usuarioId);
            if (!usuarioExiste)
            {
                return NotFound(new { mensaje = "El usuario no existe" });
            }

            var permisos = await _context.Permisos
                .AsNoTracking()
                .Include(p => p.Modulo)
                .OrderBy(p => p.ModuloId)
                .ThenBy(p => p.PermisoId)
                .ToListAsync();

            // Arquitectura 100% por usuario: el estado "asignado" proviene únicamente
            // de usuario_permisos. No se heredan ni se mezclan permisos del rol.
            var overrides = await _context.UsuarioPermisos
                .Where(up => up.UsuarioId == usuarioId)
                .Select(up => up.PermisoId)
                .ToListAsync();

            var overrideSet = overrides.ToHashSet();

            var resultado = permisos.Select(p => new
            {
                permisoId = p.PermisoId,
                moduloId = p.ModuloId,
                moduloCodigo = p.Modulo.CodigoModulo,
                moduloNombre = p.Modulo.NombreModulo,
                codigo = p.Codigo,
                nombre = p.Nombre,
                descripcion = p.Descripcion ?? string.Empty,
                asignado = overrideSet.Contains(p.PermisoId),
                heredado = false,
                personalizado = overrideSet.Contains(p.PermisoId)
            });

            return Ok(resultado);
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { mensaje = "Error al obtener los permisos del usuario", detalle = ex.Message });
        }
    }

    // ── Asignar permisos a un usuario (guarda exactamente la selección elegida) ─
    [HttpRequireRole("Admin")]
    [HttpPost("permisos/usuario/asignar")]
    public async Task<IActionResult> AsignarPermisosUsuario([FromBody] AsignarPermisoUsuarioDto? dto)
    {
        if (dto is null || dto.UsuarioId == Guid.Empty)
        {
            return BadRequest(new { mensaje = "El usuario es obligatorio" });
        }

        try
        {
            var usuarioExiste = await _context.Usuarios.AnyAsync(u => u.UsuarioId == dto.UsuarioId);
            if (!usuarioExiste)
            {
                return NotFound(new { mensaje = "El usuario no existe" });
            }

            // Guarda EXACTAMENTE la selección elegida para el usuario: permite tanto
            // otorgar permisos nuevos como quitar los que traía su rol.
            var seleccion = (dto.PermisoIds ?? new List<int>()).Distinct().ToList();

            var existentes = await _context.UsuarioPermisos
                .Where(up => up.UsuarioId == dto.UsuarioId)
                .ToListAsync();
            _context.UsuarioPermisos.RemoveRange(existentes);

            foreach (var permisoId in seleccion)
            {
                _context.UsuarioPermisos.Add(new UsuarioPermiso { UsuarioId = dto.UsuarioId, PermisoId = permisoId });
            }

            await _context.SaveChangesAsync();

            return Ok(new { mensaje = "Permisos asignados correctamente" });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { mensaje = "Error al asignar los permisos", detalle = ex.Message });
        }
    }

    // ── Restablecer permisos del usuario (borra excepciones; obedece 100% al rol) ─
    [HttpRequireRole("Admin")]
    [HttpDelete("permisos/usuario/{usuarioId:guid}")]
    public async Task<IActionResult> RestablecerPermisosUsuario(Guid usuarioId)
    {
        try
        {
            var usuarioExiste = await _context.Usuarios.AnyAsync(u => u.UsuarioId == usuarioId);
            if (!usuarioExiste)
            {
                return NotFound(new { mensaje = "El usuario no existe" });
            }

            var existentes = await _context.UsuarioPermisos
                .Where(up => up.UsuarioId == usuarioId)
                .ToListAsync();
            _context.UsuarioPermisos.RemoveRange(existentes);

            await _context.SaveChangesAsync();

            return Ok(new { mensaje = "Permisos del rol restablecidos" });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { mensaje = "Error al restablecer los permisos", detalle = ex.Message });
        }
    }

    // ── Auditoría de acciones (solo administradores) ─────────────────────────
    [HttpRequireRole("Admin")]
    [HttpRequirePermission("seguridad.permisos")]
    [HttpGet("auditoria")]
    public async Task<IActionResult> Auditoria(
        [FromQuery] Guid? usuarioId = null,
        [FromQuery] string? modulo = null,
        [FromQuery] string? metodo = null,
        [FromQuery] string? accion = null,
        [FromQuery] DateTime? desde = null,
        [FromQuery] DateTime? hasta = null,
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanio = 50)
    {
        try
        {
            pagina = Math.Max(1, pagina);
            tamanio = Math.Clamp(tamanio, 1, 200);

            using var connection = _context.Database.GetDbConnection();
            connection.Open();

            var where = new List<string>();
            var parameters = new DynamicParameters();

            // La auditoría es global: por defecto se muestran las acciones de todos los
            // usuarios. Solo se acota cuando el administrador elige un usuario concreto.
            if (usuarioId.HasValue)
            {
                where.Add("a.usuario_id = @UsuarioId");
                parameters.Add("UsuarioId", usuarioId.Value);
            }
            if (!string.IsNullOrWhiteSpace(modulo))
            {
                var moduloFiltro = modulo.Trim().ToLowerInvariant();
                if (moduloFiltro is "donaciones" or "adquisiciones")
                {
                    where.Add("LOWER(a.modulo) IN ('donaciones', 'adquisiciones')");
                }
                else
                {
                    where.Add("LOWER(a.modulo) = @Modulo");
                    parameters.Add("Modulo", moduloFiltro);
                }
            }
            if (!string.IsNullOrWhiteSpace(metodo))
            {
                where.Add("a.metodo = @Metodo");
                parameters.Add("Metodo", metodo.Trim().ToUpperInvariant());
            }
            if (!string.IsNullOrWhiteSpace(accion))
            {
                where.Add("a.accion = @Accion");
                parameters.Add("Accion", accion.Trim());
            }
            if (desde.HasValue)
            {
                where.Add("a.fecha_hora::date >= @Desde::date");
                parameters.Add("Desde", desde.Value);
            }
            if (hasta.HasValue)
            {
                where.Add("a.fecha_hora::date <= @Hasta::date");
                parameters.Add("Hasta", hasta.Value);
            }

            var whereSql = where.Count > 0 ? "WHERE " + string.Join(" AND ", where) : "";

            var total = await connection.ExecuteScalarAsync<int>(
                $"SELECT COUNT(*) FROM bitacora_acciones a {whereSql}", parameters);

            parameters.Add("Tamanio", tamanio);
            parameters.Add("Offset", (pagina - 1) * tamanio);

            var items = (await connection.QueryAsync<AuditoriaRow>(
                $@"SELECT a.accion_id, a.usuario_id, a.usuario_nombre, a.metodo,
                           CASE
                               WHEN LOWER(a.modulo) IN ('donaciones', 'adquisiciones') THEN 'Adquisiciones'
                               ELSE a.modulo
                           END AS modulo,
                           a.accion, a.fecha_hora,
                          u.username AS usuario_username,
                          COALESCE(NULLIF(TRIM(CONCAT(p.primer_nombre, ' ', p.segundo_nombre, ' ', p.primer_apellido, ' ', p.segundo_apellido)), ''), a.usuario_nombre) AS nombre_completo,
                          (SELECT r.nombre
                             FROM usuario_roles ur
                             JOIN roles r ON r.rol_id = ur.rol_id
                            WHERE ur.usuario_id = a.usuario_id
                            ORDER BY ur.rol_id
                            LIMIT 1) AS usuario_rol,
                          to_jsonb(a)->>'entidad_id' AS entidad_id,
                          to_jsonb(a)->>'descripcion_legible' AS descripcion_legible,
                          to_jsonb(a)->>'detalle_payload' AS detalle_payload
                   FROM bitacora_acciones a
                   LEFT JOIN usuarios u ON u.usuario_id = a.usuario_id
                   LEFT JOIN personal p ON p.personal_id = u.personal_id
                   {whereSql}
                   ORDER BY a.fecha_hora DESC
                   LIMIT @Tamanio OFFSET @Offset", parameters)).ToList();

            return Ok(new { items, total, pagina, tamanio });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error al obtener la auditoría");
            return StatusCode(500, new { mensaje = "Error al obtener la auditoría", detalle = ex.Message });
        }
    }

    private sealed class AuditoriaRow
    {
        public long AccionId { get; set; }
        public Guid? UsuarioId { get; set; }
        public string? UsuarioNombre { get; set; }
        public string Metodo { get; set; } = string.Empty;
        public string Modulo { get; set; } = string.Empty;
        public string Accion { get; set; } = string.Empty;
        public DateTime FechaHora { get; set; }
        public string? UsuarioUsername { get; set; }
        public string? NombreCompleto { get; set; }
        public string? UsuarioRol { get; set; }
        public string? EntidadId { get; set; }
        public string? DescripcionLegible { get; set; }
        public string? DetallePayload { get; set; }
    }
}
