using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Dapper;
using Npgsql;
using Backend_Sub33.Attributes;
using Backend_Sub33.DTOs.Personal;
using Backend_Sub33.Services;

namespace Backend_Sub33.Controllers;

[ApiController]
[Route("api/personal")]
[Authorize]
public class PersonalController : ApiControllerBase
{
    private readonly IPersonalService _personalService;
    private readonly IConfiguration _config;
    private readonly ICurrentUser _currentUser;

    public PersonalController(IPersonalService personalService, IConfiguration config, ICurrentUser currentUser)
    {
        _personalService = personalService;
        _config = config;
        _currentUser = currentUser;
    }

    private System.Data.Common.DbConnection AbrirConexion()
    {
        var connectionString = _config.GetConnectionString("PostgreSQL")
            ?? throw new InvalidOperationException("No se encontró la cadena de conexión de la base de datos.");
        var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        return connection;
    }

    [HttpGet]
    public async Task<IActionResult> GetResumen(
        [FromQuery] int pagina = 1,
        [FromQuery] int tamanio = 10,
        [FromQuery] int? rangoId = null,
        [FromQuery] bool? estado = null,
        [FromQuery] string? busqueda = null,
        CancellationToken ct = default)
        => Respond(await _personalService.GetResumenAsync(pagina, tamanio, rangoId, estado, busqueda, ct));

    [HttpGet("estadisticas")]
    public async Task<IActionResult> GetEstadisticas(CancellationToken ct)
        => Respond(await _personalService.GetEstadisticasAsync(ct));

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
        => Respond(await _personalService.GetByIdAsync(id, ct));

    [HttpRequirePermission("personal.crear")]
    [HttpPost]
    public async Task<IActionResult> Crear([FromBody] CreatePersonalDto? dto, CancellationToken ct)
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
            await _personalService.CreateAsync(dto, ct),
            "Personal registrado correctamente.",
            StatusCodes.Status201Created);
    }

    [HttpRequirePermission("personal.editar")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Actualizar(Guid id, [FromBody] UpdatePersonalDto? dto, CancellationToken ct)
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
            await _personalService.UpdateAsync(id, dto, ct),
            "Personal actualizado correctamente.");
    }

    [HttpRequirePermission("personal.cambiar-estado")]
    [HttpPatch("{id:guid}/estado")]
    public async Task<IActionResult> CambiarEstado(Guid id, [FromBody] CambiarEstadoDto? dto, CancellationToken ct)
        => dto is null
            ? BadRequest("El cuerpo de la solicitud es requerido.")
            : Respond(
                await _personalService.ChangeEstadoAsync(id, dto.Estado, ct),
                dto.Estado ? "Personal activado correctamente." : "Personal desactivado correctamente.");

    [HttpRequirePermission("personal.acceso-sistema")]
    [HttpPut("{id:guid}/acceso-sistema")]
    public async Task<IActionResult> ActualizarAcceso(Guid id, [FromBody] AccesoSistemaUpdateDto? dto, CancellationToken ct)
        => dto is null
            ? BadRequest("El cuerpo de la solicitud es requerido.")
            : Respond(await _personalService.ActualizarAccesoSistemaAsync(id, dto.Username, dto.Password, dto.Email, dto.RolId, ct), "Acceso al sistema actualizado correctamente.");

    [HttpRequirePermission("personal.acceso-sistema")]
    [HttpPost("{id:guid}/reenviar-credenciales")]
    public async Task<IActionResult> ReenviarCredenciales(Guid id, CancellationToken ct)
        => Respond(await _personalService.ReenviarCredencialesAsync(id, ct), "Credenciales reenviadas correctamente.");

    [HttpRequirePermission("personal.eliminar")]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Eliminar(Guid id, CancellationToken ct)
        => Respond(await _personalService.DeleteAsync(id, ct), "Personal desactivado correctamente.");

    // ───────────────────────── Actas administrativas ─────────────────────────

    [Authorize]
    [HttpGet("actas")]
    public async Task<IActionResult> GetActas()
    {
        if (!_currentUser.EsAdmin && !_currentUser.TienePermiso("personal.actas")) return Forbid();
        using var conn = AbrirConexion();
        var items = await conn.QueryAsync<ActaDto>(
            "SELECT * FROM personal_actas ORDER BY fecha DESC, id DESC");
        return Ok(items);
    }

    [Authorize]
    [HttpGet("asignaciones-incumplidas")]
    public async Task<IActionResult> GetAsignacionesIncumplidas()
    {
        if (!_currentUser.EsAdmin && !_currentUser.TienePermiso("personal.actas")) return Forbid();
        using var conn = AbrirConexion();
        var items = await conn.QueryAsync<AsignacionIncumplidaDto>(@"
            SELECT 'Mantenimiento' AS asignacion_tipo, a.asignacion_id, a.vehiculo_id,
                   COALESCE(NULLIF(v.no_unidad,''), NULLIF(v.placa,''), NULLIF(v.codigo,''), '#' || a.vehiculo_id) AS unidad_codigo,
                   COALESCE(NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido)), ''), u.username) AS nombre_responsable,
                   p.personal_id,
                   COALESCE(cr.rango, '') AS cargo_grado,
                   a.fecha_programada,
                   NULLIF(TRIM(regexp_replace(COALESCE(a.observaciones,''), '\s*Atraso \([0-9]+ d[^)]*\):[\s\S]*$', '')), '') AS instruccion,
                   NULLIF(TRIM((regexp_match(COALESCE(a.observaciones,''), 'Atraso \([0-9]+ d[^)]*\):\s*([\s\S]*)$'))[1]), '') AS motivo_tardanza,
                   CASE WHEN a.completada_en IS NOT NULL
                        THEN GREATEST(0, (a.completada_en::date - a.fecha_programada))
                        ELSE GREATEST(0, (CURRENT_DATE - a.fecha_programada)) END AS dias_atraso,
                   (a.completada_en IS NOT NULL) AS completada,
                   EXISTS (SELECT 1 FROM personal_actas pa WHERE pa.asignacion_tipo = 'Mantenimiento' AND pa.asignacion_id = a.asignacion_id) AS tiene_acta
            FROM asignaciones_mantenimiento a
            LEFT JOIN vehiculos v ON v.vehiculo_id = a.vehiculo_id
            LEFT JOIN usuarios u ON u.usuario_id = a.piloto_usuario_id
            LEFT JOIN personal p ON p.personal_id = u.personal_id
            LEFT JOIN cat_rangos cr ON cr.rango_id = p.rango_id
            WHERE (a.completada_en IS NULL AND a.fecha_programada < CURRENT_DATE)
               OR (a.completada_en IS NOT NULL AND (a.completada_en::date - a.fecha_programada) > 0)
            UNION ALL
            SELECT 'Servicio' AS asignacion_tipo, e.id AS asignacion_id, e.vehiculo_id,
                   COALESCE(NULLIF(v.no_unidad,''), NULLIF(v.placa,''), NULLIF(v.codigo,''), '#' || e.vehiculo_id) AS unidad_codigo,
                   COALESCE(NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido)), ''), u.username) AS nombre_responsable,
                   p.personal_id,
                   COALESCE(cr.rango, '') AS cargo_grado,
                   e.fecha_programada,
                   NULLIF(TRIM(e.descripcion), '') AS instruccion,
                   NULL::text AS motivo_tardanza,
                   CASE WHEN e.fecha_realizacion IS NOT NULL
                        THEN GREATEST(0, (e.fecha_realizacion::date - e.fecha_programada))
                        ELSE GREATEST(0, (CURRENT_DATE - e.fecha_programada)) END AS dias_atraso,
                   (e.fecha_realizacion IS NOT NULL) AS completada,
                   EXISTS (SELECT 1 FROM personal_actas pa WHERE pa.asignacion_tipo = 'Servicio' AND pa.asignacion_id = e.id) AS tiene_acta
            FROM asignaciones_emergencias e
            LEFT JOIN vehiculos v ON v.vehiculo_id = e.vehiculo_id
            LEFT JOIN usuarios u ON u.usuario_id = e.piloto_usuario_id
            LEFT JOIN personal p ON p.personal_id = u.personal_id
            LEFT JOIN cat_rangos cr ON cr.rango_id = p.rango_id
            WHERE (e.fecha_realizacion IS NULL AND e.fecha_programada < CURRENT_DATE)
               OR (e.fecha_realizacion IS NOT NULL AND (e.fecha_realizacion::date - e.fecha_programada) > 0)
            ORDER BY fecha_programada ASC");
        return Ok(items);
    }

    [Authorize]
    [HttpPost("actas")]
    public async Task<IActionResult> CrearActa([FromBody] ActaCreateDto? dto)
    {
        if (!_currentUser.EsAdmin && !_currentUser.TienePermiso("personal.actas")) return Forbid();
        if (dto is null
            || string.IsNullOrWhiteSpace(dto.NombreInvolucrado)
            || string.IsNullOrWhiteSpace(dto.TituloHecho)
            || string.IsNullOrWhiteSpace(dto.Descripcion))
        {
            return BadRequest("Nombre del involucrado, título del hecho y descripción son obligatorios.");
        }

        using var conn = AbrirConexion();
        using var tx = conn.BeginTransaction();
        var fecha = (dto.Fecha ?? DateTime.Today).Date;
        var anio = fecha.Year;
        var siguiente = await conn.ExecuteScalarAsync<int>(@"
            SELECT COALESCE(MAX(NULLIF(regexp_replace(correlativo, '^ACTA-33-' || @Anio || '-', ''), '')::int), 0) + 1
            FROM personal_actas
            WHERE correlativo LIKE 'ACTA-33-' || @Anio || '-%'", new { Anio = anio }, tx);
        var correlativo = $"ACTA-33-{anio}-{siguiente:D3}";
        var creadoPor = User?.FindFirst("nombre")?.Value ?? User?.Identity?.Name ?? "Administrador";

        var id = await conn.ExecuteScalarAsync<int>(@"
            INSERT INTO personal_actas
                (correlativo, fecha, personal_id, nombre_involucrado, cargo_grado, tipo_origen,
                 asignacion_tipo, asignacion_id, unidad_codigo, fecha_programada, dias_atraso,
                 motivo_tardanza, titulo_hecho, descripcion, resolucion, creado_por)
            VALUES
                (@Correlativo, @Fecha, @PersonalId, @NombreInvolucrado, @CargoGrado, @TipoOrigen,
                 @AsignacionTipo, @AsignacionId, @UnidadCodigo, @FechaProgramada, @DiasAtraso,
                 @MotivoTardanza, @TituloHecho, @Descripcion, @Resolucion, @CreadoPor)
            RETURNING id",
            new
            {
                Correlativo = correlativo,
                Fecha = fecha,
                PersonalId = dto.PersonalId,
                NombreInvolucrado = dto.NombreInvolucrado.Trim(),
                CargoGrado = dto.CargoGrado,
                TipoOrigen = string.IsNullOrWhiteSpace(dto.TipoOrigen) ? "Manual" : dto.TipoOrigen,
                AsignacionTipo = dto.AsignacionTipo,
                AsignacionId = dto.AsignacionId,
                UnidadCodigo = dto.UnidadCodigo,
                FechaProgramada = dto.FechaProgramada?.Date,
                DiasAtraso = dto.DiasAtraso ?? 0,
                MotivoTardanza = dto.MotivoTardanza,
                TituloHecho = dto.TituloHecho.Trim(),
                Descripcion = dto.Descripcion.Trim(),
                Resolucion = dto.Resolucion,
                CreadoPor = creadoPor
            }, tx);

        try
        {
            await conn.ExecuteAsync(@"
                INSERT INTO bitacora_acciones
                    (usuario_id, usuario_nombre, metodo, ruta, modulo, accion, fecha_hora, entidad_id, descripcion_legible)
                VALUES
                    (@UsuarioId, @UsuarioNombre, 'POST', '/api/personal/actas', 'personal', 'Crear acta', NOW(), @EntidadId, @Descripcion)",
                new
                {
                    UsuarioId = _currentUser.UsuarioId,
                    UsuarioNombre = creadoPor,
                    EntidadId = id.ToString(),
                    Descripcion = $"Acta {correlativo} creada"
                }, tx);
        }
        catch
        {
            // La bitácora no debe bloquear el registro del acta.
        }

        tx.Commit();
        var creada = await conn.QuerySingleAsync<ActaDto>("SELECT * FROM personal_actas WHERE id = @Id", new { Id = id });
        return Ok(creada);
    }

    [Authorize]
    [HttpDelete("actas/{id:int}")]
    public async Task<IActionResult> EliminarActa(int id)
    {
        if (!_currentUser.EsAdmin && !_currentUser.TienePermiso("personal.actas")) return Forbid();
        using var conn = AbrirConexion();
        var afectados = await conn.ExecuteAsync("DELETE FROM personal_actas WHERE id = @Id", new { Id = id });
        if (afectados == 0) return NotFound();
        return Ok(new { ok = true });
    }
}

public sealed class ActaCreateDto
{
    public DateTime? Fecha { get; set; }
    public Guid? PersonalId { get; set; }
    public string NombreInvolucrado { get; set; } = string.Empty;
    public string? CargoGrado { get; set; }
    public string TipoOrigen { get; set; } = "Manual";
    public string? AsignacionTipo { get; set; }
    public int? AsignacionId { get; set; }
    public string? UnidadCodigo { get; set; }
    public DateTime? FechaProgramada { get; set; }
    public int? DiasAtraso { get; set; }
    public string? MotivoTardanza { get; set; }
    public string TituloHecho { get; set; } = string.Empty;
    public string Descripcion { get; set; } = string.Empty;
    public string? Resolucion { get; set; }
}

public sealed class ActaDto
{
    public int Id { get; set; }
    public string Correlativo { get; set; } = string.Empty;
    public DateTime Fecha { get; set; }
    public Guid? PersonalId { get; set; }
    public string NombreInvolucrado { get; set; } = string.Empty;
    public string? CargoGrado { get; set; }
    public string TipoOrigen { get; set; } = string.Empty;
    public string? AsignacionTipo { get; set; }
    public int? AsignacionId { get; set; }
    public string? UnidadCodigo { get; set; }
    public DateTime? FechaProgramada { get; set; }
    public int DiasAtraso { get; set; }
    public string? MotivoTardanza { get; set; }
    public string TituloHecho { get; set; } = string.Empty;
    public string Descripcion { get; set; } = string.Empty;
    public string? Resolucion { get; set; }
    public string CreadoPor { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public sealed class AsignacionIncumplidaDto
{
    public string AsignacionTipo { get; set; } = string.Empty;
    public int AsignacionId { get; set; }
    public int? VehiculoId { get; set; }
    public string? UnidadCodigo { get; set; }
    public string? NombreResponsable { get; set; }
    public Guid? PersonalId { get; set; }
    public string? CargoGrado { get; set; }
    public DateTime FechaProgramada { get; set; }
    public string? Instruccion { get; set; }
    public string? MotivoTardanza { get; set; }
    public int DiasAtraso { get; set; }
    public bool Completada { get; set; }
    public bool TieneActa { get; set; }
}
