using System.Data;
using System.Data.Common;
using Dapper;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Backend_Sub33.Common;
using Backend_Sub33.Data;
using Backend_Sub33.DTOs.Vehiculos;
using Backend_Sub33.Helpers;

namespace Backend_Sub33.Services;

public class VehiculoService : IVehiculoService
{
    private static readonly HashSet<string> EstadosOperativos = new(StringComparer.OrdinalIgnoreCase)
    {
        "Operativa", "En Servicio", "Mantenimiento", "Fuera de Servicio"
    };

    private static readonly HashSet<string> Origenes = new(StringComparer.OrdinalIgnoreCase)
    {
        "Compra Propia", "Donado"
    };

    private static readonly HashSet<string> EstadosRegistro = new(StringComparer.OrdinalIgnoreCase)
    {
        "Activo", "Inactivo"
    };

    private static readonly HashSet<string> EstadosMantenimiento = new(StringComparer.OrdinalIgnoreCase)
    {
        "En proceso", "Finalizado"
    };

    private readonly AppDbContext _context;
    private readonly ICurrentUser _currentUser;

    public VehiculoService(AppDbContext context, ICurrentUser currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    private DbConnection AbrirConexion()
    {
        var connectionString = _context.Database.GetConnectionString()
            ?? throw new InvalidOperationException("No se encontró la cadena de conexión de la base de datos.");
        var connection = new NpgsqlConnection(connectionString);
        connection.Open();
        return connection;
    }

    private sealed class VinculosRow
    {
        public int? DonacionId { get; set; }
        public int? ItemId { get; set; }
    }

    private const string VehiculoSelect = @"
        SELECT v.vehiculo_id, v.codigo, v.tipo_id, t.nombre AS tipo_nombre,
               v.marca, v.modelo, v.anio, v.color, v.placa, v.chasis, v.motor,
               v.no_unidad, v.combustible, v.capacidad_tanque, v.kilometraje,
               v.condicion_llantas, v.volante_direccion, v.seguro_hasta, v.estado_operativo,
               v.origen, v.donacion_id, v.estado, v.valor_unitario, v.ubicacion,
               v.created_at, v.updated_at,
               d.donante, d.dpi_nit, d.telefono, d.fecha AS fecha_donacion, d.no_recibo AS no_recibo_donacion,
               i.item_id, i.fecha_baja,
               lm.kilometraje_proximo_servicio,
               lm.fecha_siguiente_mantenimiento,
               lm.tipo_aceite
        FROM vehiculos v
        LEFT JOIN cat_tipos_vehiculo t ON t.tipo_vehiculo_id = v.tipo_id
        LEFT JOIN donaciones d ON d.donacion_id = v.donacion_id
        LEFT JOIN inventario_items i ON i.vehiculo_id = v.vehiculo_id
        LEFT JOIN LATERAL (
            SELECT m.kilometraje_proximo_servicio, m.fecha_siguiente_mantenimiento, m.tipo_aceite
            FROM vehiculo_mantenimientos m
            WHERE m.vehiculo_id = v.vehiculo_id
            ORDER BY m.fecha_ingreso DESC, m.mantenimiento_id DESC
            LIMIT 1
        ) lm ON TRUE";

    private const string CuponSelect = @"
        SELECT c.registro_id, p.periodo_id, p.anio, p.mes, c.vehiculo_id,
               v.codigo AS vehiculo_codigo, v.placa AS placas,
               t.nombre AS tipo_unidad, c.fecha, c.responsable, c.kilometraje,
               c.galonaje, c.comision_no, c.gasolinera_id,
               g.nombre AS gasolinera_nombre, c.cupon_del, c.cupon_al,
               c.total_cupones, c.valor_cupon, c.haber, c.firmado, c.saldo,
               c.observaciones
        FROM vehiculo_cupones c
        INNER JOIN vehiculo_cupones_periodos p ON p.periodo_id = c.periodo_id
        LEFT JOIN vehiculos v ON v.vehiculo_id = c.vehiculo_id
        LEFT JOIN cat_tipos_vehiculo t ON t.tipo_vehiculo_id = v.tipo_id
        LEFT JOIN cat_gasolineras g ON g.gasolinera_id = c.gasolinera_id";

    private const string AsignacionSelect = @"
        SELECT a.asignacion_id, a.vehiculo_id,
               t.nombre AS tipo_unidad, v.no_unidad, v.codigo, v.placa, v.marca, v.modelo,
                a.piloto_usuario_id, p.personal_id AS piloto_personal_id,
                COALESCE(
                    NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre,
                                              p.primer_apellido, p.segundo_apellido)), ''),
                    u.username) AS piloto_nombre,
                 a.tipo_servicio, a.fecha_programada, a.observaciones,
                 a.aceptada, a.aceptada_en, a.mantenimiento_id, a.completada_en, a.created_at,
                 a.reactivada_en,
                CASE
                    WHEN a.mantenimiento_id IS NOT NULL THEN 'Realizado'
                    WHEN CURRENT_DATE > a.fecha_programada THEN 'No lo realizó'
                    WHEN a.aceptada THEN 'Aceptada'
                    ELSE 'Pendiente de aceptar'
                END AS estado,
                m.tipo AS mantenimiento_tipo,
                m.fecha_ingreso AS mantenimiento_fecha_ingreso,
                m.fecha_retorno AS mantenimiento_fecha_retorno,
                tl.nombre AS mantenimiento_taller_nombre,
                m.kilometraje AS mantenimiento_kilometraje,
                m.kilometraje_proximo_servicio AS mantenimiento_kilometraje_proximo_servicio,
                m.fecha_siguiente_mantenimiento AS mantenimiento_fecha_siguiente,
                m.tipo_aceite AS mantenimiento_tipo_aceite,
                m.costo AS mantenimiento_costo,
                m.descripcion AS mantenimiento_descripcion,
                m.recomendaciones AS mantenimiento_recomendaciones,
                m.piloto_permanente AS mantenimiento_piloto_permanente,
                m.piloto_voluntario AS mantenimiento_piloto_voluntario,
                m.horario_turno AS mantenimiento_horario_turno,
                m.estado AS mantenimiento_estado
        FROM asignaciones_mantenimiento a
        LEFT JOIN vehiculos v ON v.vehiculo_id = a.vehiculo_id
        LEFT JOIN cat_tipos_vehiculo t ON t.tipo_vehiculo_id = v.tipo_id
        LEFT JOIN usuarios u ON u.usuario_id = a.piloto_usuario_id
        LEFT JOIN personal p ON p.personal_id = u.personal_id
        LEFT JOIN vehiculo_mantenimientos m ON m.mantenimiento_id = a.mantenimiento_id
        LEFT JOIN cat_talleres tl ON tl.taller_id = m.taller_id";

    // ── Listado ──────────────────────────────────────────────────────────────
    public async Task<ServiceResult<VehiculoResumenDto>> GetResumenAsync()
    {
        try
        {
            using var connection = AbrirConexion();

            var resumen = await connection.QueryFirstOrDefaultAsync<VehiculoResumenDto>(@"
                SELECT
                    COUNT(*)::int AS total_unidades,
                    COUNT(*) FILTER (WHERE estado = 'Activo' AND estado_operativo IN ('Operativa', 'En Servicio'))::int AS operativas,
                    COUNT(*) FILTER (WHERE estado = 'Activo' AND estado_operativo = 'Mantenimiento')::int AS en_mantenimiento,
                    COUNT(*) FILTER (WHERE estado = 'Activo' AND origen = 'Donado')::int AS donados,
                    COUNT(*) FILTER (WHERE estado = 'Inactivo')::int AS bajas,
                    COALESCE(SUM(valor_unitario) FILTER (WHERE estado = 'Activo'), 0)::numeric(12,2) AS valor_flota
                FROM vehiculos");

            return ServiceResult<VehiculoResumenDto>.Success(resumen ?? new VehiculoResumenDto());
        }
        catch (Exception ex)
        {
            return ServiceResult<VehiculoResumenDto>.Internal($"Error al obtener resumen de vehículos: {ex.Message}");
        }
    }

    public async Task<ServiceResult<VehiculoListResponseDto>> GetPaginadoAsync(VehiculoFiltrosDto filtros)
    {
        try
        {
            var pagina = filtros.Pagina < 1 ? 1 : filtros.Pagina;
            var tamano = filtros.TamanoPagina is < 1 or > 500 ? 10 : filtros.TamanoPagina;

            var where = new List<string>();
            var parameters = new DynamicParameters();

            if (!string.IsNullOrWhiteSpace(filtros.Busqueda))
            {
                where.Add(@"(
                    v.codigo ILIKE @Busqueda OR v.placa ILIKE @Busqueda OR
                    v.marca ILIKE @Busqueda OR v.modelo ILIKE @Busqueda OR
                    v.chasis ILIKE @Busqueda OR v.motor ILIKE @Busqueda OR
                    t.nombre ILIKE @Busqueda)");
                parameters.Add("Busqueda", $"%{filtros.Busqueda.Trim()}%");
            }

            if (filtros.TipoId.HasValue)
            {
                where.Add("v.tipo_id = @TipoId");
                parameters.Add("TipoId", filtros.TipoId.Value);
            }

            if (!string.IsNullOrWhiteSpace(filtros.EstadoOperativo))
            {
                where.Add("v.estado_operativo = @EstadoOperativo");
                parameters.Add("EstadoOperativo", filtros.EstadoOperativo);
            }

            if (!string.IsNullOrWhiteSpace(filtros.Origen))
            {
                where.Add("v.origen = @Origen");
                parameters.Add("Origen", filtros.Origen);
            }

            if (!string.IsNullOrWhiteSpace(filtros.Estado))
            {
                where.Add("v.estado = @Estado");
                parameters.Add("Estado", filtros.Estado);
            }

            var whereSql = where.Count > 0 ? " WHERE " + string.Join(" AND ", where) : "";
            parameters.Add("Tamano", tamano);
            parameters.Add("Offset", (pagina - 1) * tamano);

            using var connection = AbrirConexion();

            var total = await connection.ExecuteScalarAsync<int>($@"
                SELECT COUNT(*)
                FROM vehiculos v
                LEFT JOIN cat_tipos_vehiculo t ON t.tipo_vehiculo_id = v.tipo_id
                {whereSql}", parameters);

            var items = (await connection.QueryAsync<VehiculoDto>($@"
                {VehiculoSelect}
                {whereSql}
                ORDER BY v.vehiculo_id DESC
                LIMIT @Tamano OFFSET @Offset", parameters)).ToList();

            return ServiceResult<VehiculoListResponseDto>.Success(new VehiculoListResponseDto
            {
                Items = items,
                TotalItems = total,
                PaginaActual = pagina,
                TamanoPagina = tamano,
                TotalPaginas = tamano > 0 ? (int)Math.Ceiling(total / (double)tamano) : 0
            });
        }
        catch (Exception ex)
        {
            return ServiceResult<VehiculoListResponseDto>.Internal($"Error al listar vehículos: {ex.Message}");
        }
    }

    public async Task<ServiceResult<VehiculoDto>> GetByIdAsync(int id)
    {
        try
        {
            using var connection = AbrirConexion();

            var vehiculo = await connection.QueryFirstOrDefaultAsync<VehiculoDto>(
                $"{VehiculoSelect} WHERE v.vehiculo_id = @Id", new { Id = id });

            if (vehiculo == null)
            {
                return ServiceResult<VehiculoDto>.NotFound("Vehículo no encontrado.");
            }

            vehiculo.Mantenimientos = (await connection.QueryAsync<VehiculoMantenimientoDto>(@"
                SELECT m.*, tl.nombre AS taller_nombre
                FROM vehiculo_mantenimientos m
                LEFT JOIN cat_talleres tl ON tl.taller_id = m.taller_id
                WHERE m.vehiculo_id = @Id AND m.eliminado_en IS NULL
                ORDER BY m.fecha_ingreso DESC, m.mantenimiento_id DESC",
                new { Id = id })).ToList();

            vehiculo.Cupones = (await connection.QueryAsync<VehiculoCuponDto>(
                $"{CuponSelect} WHERE c.vehiculo_id = @Id ORDER BY c.fecha DESC, c.registro_id DESC",
                new { Id = id })).ToList();

            return ServiceResult<VehiculoDto>.Success(vehiculo);
        }
        catch (Exception ex)
        {
            return ServiceResult<VehiculoDto>.Internal($"Error al obtener vehículo: {ex.Message}");
        }
    }

    // ── Alta / edición ───────────────────────────────────────────────────────
    public async Task<ServiceResult<VehiculoDto>> CreateAsync(VehiculoCreateDto dto)
    {
        var validacion = Validar(dto);
        if (validacion != null)
        {
            return ServiceResult<VehiculoDto>.BadRequest(validacion);
        }

        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var codigo = string.IsNullOrWhiteSpace(dto.Codigo) ? null : dto.Codigo.Trim();
            if (codigo != null)
            {
                var repetido = await connection.ExecuteScalarAsync<bool>(
                    "SELECT EXISTS(SELECT 1 FROM vehiculos WHERE codigo = @Codigo)",
                    new { Codigo = codigo }, transaction);
                if (repetido)
                {
                    return ServiceResult<VehiculoDto>.Conflict("El código interno ya está registrado.");
                }
            }

            var id = await connection.QuerySingleAsync<int>($@"
                INSERT INTO vehiculos
                    (codigo, tipo_id, marca, modelo, anio, color, placa, chasis, motor,
                     no_unidad, combustible, capacidad_tanque, kilometraje, condicion_llantas, volante_direccion,
                     seguro_hasta, estado_operativo, origen, estado, valor_unitario, ubicacion,
                     created_at, updated_at)
                VALUES
                    (@Codigo, @TipoId, @Marca, @Modelo, @Anio, @Color, @Placa, @Chasis, @Motor,
                     @NoUnidad, @Combustible, @CapacidadTanque, @Kilometraje, @CondicionLlantas, @VolanteDireccion,
                     @SeguroHasta, @EstadoOperativo, @Origen, @Estado, @ValorUnitario, @Ubicacion,
                     CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING vehiculo_id;",
                Parametros(dto), transaction);

            await SincronizarDonacionEInventarioAsync(connection, transaction, id, dto);

            transaction.Commit();
            return await GetByIdAsync(id);
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult<VehiculoDto>.Internal($"Error al registrar vehículo: {ex.Message}");
        }
    }

    public async Task<ServiceResult<VehiculoDto>> UpdateAsync(int id, VehiculoUpdateDto dto)
    {
        var validacion = Validar(dto);
        if (validacion != null)
        {
            return ServiceResult<VehiculoDto>.BadRequest(validacion);
        }

        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var existe = await connection.ExecuteScalarAsync<int>(
                "SELECT COUNT(*) FROM vehiculos WHERE vehiculo_id = @Id", new { Id = id }, transaction);
            if (existe == 0)
            {
                return ServiceResult<VehiculoDto>.NotFound("Vehículo no encontrado.");
            }

            var codigo = string.IsNullOrWhiteSpace(dto.Codigo) ? null : dto.Codigo.Trim();
            if (codigo != null)
            {
                var repetido = await connection.ExecuteScalarAsync<bool>(
                    "SELECT EXISTS(SELECT 1 FROM vehiculos WHERE codigo = @Codigo AND vehiculo_id <> @Id)",
                    new { Codigo = codigo, Id = id }, transaction);
                if (repetido)
                {
                    return ServiceResult<VehiculoDto>.Conflict("El código interno ya está registrado.");
                }
            }

            var parameters = Parametros(dto);
            parameters.Add("Id", id);

            await connection.ExecuteAsync(@"
                UPDATE vehiculos SET
                    codigo = @Codigo,
                    tipo_id = @TipoId,
                    marca = @Marca,
                    modelo = @Modelo,
                    anio = @Anio,
                    color = @Color,
                    placa = @Placa,
                    chasis = @Chasis,
                    motor = @Motor,
                    no_unidad = @NoUnidad,
                    combustible = @Combustible,
                    capacidad_tanque = @CapacidadTanque,
                    kilometraje = @Kilometraje,
                    condicion_llantas = @CondicionLlantas,
                    volante_direccion = @VolanteDireccion,
                    seguro_hasta = @SeguroHasta,
                    estado_operativo = @EstadoOperativo,
                    origen = @Origen,
                    estado = @Estado,
                    valor_unitario = @ValorUnitario,
                    ubicacion = @Ubicacion,
                    updated_at = CURRENT_TIMESTAMP
                WHERE vehiculo_id = @Id", parameters, transaction);

            await SincronizarDonacionEInventarioAsync(connection, transaction, id, dto);

            transaction.Commit();
            return await GetByIdAsync(id);
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult<VehiculoDto>.Internal($"Error al actualizar vehículo: {ex.Message}");
        }
    }

    public async Task<ServiceResult<VehiculoDto>> ChangeEstadoAsync(int id, string estado)
    {
        var nuevoEstado = EstadosRegistro.Contains(estado) ? Normalizar(estado) : null;
        if (nuevoEstado == null)
        {
            return ServiceResult<VehiculoDto>.BadRequest("Estado inválido. Use Activo o Inactivo.");
        }

        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var afectados = await connection.ExecuteAsync(
                "UPDATE vehiculos SET estado = @Estado, updated_at = CURRENT_TIMESTAMP WHERE vehiculo_id = @Id",
                new { Estado = nuevoEstado, Id = id }, transaction);

            if (afectados == 0)
            {
                return ServiceResult<VehiculoDto>.NotFound("Vehículo no encontrado.");
            }

            var estadoInv = nuevoEstado == "Inactivo" ? "Baja" : "Activo";
            await connection.ExecuteAsync(@"
                UPDATE inventario_items SET
                    estado = @Estado,
                    fecha_baja = CASE WHEN @Estado = 'Baja' THEN CURRENT_DATE ELSE NULL END
                WHERE vehiculo_id = @Id",
                new { Estado = estadoInv, Id = id }, transaction);

            transaction.Commit();
            return await GetByIdAsync(id);
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult<VehiculoDto>.Internal($"Error al cambiar estado: {ex.Message}");
        }
    }

    public async Task<ServiceResult<VehiculoDto>> ChangeEstadoOperativoAsync(int id, string estadoOperativo)
    {
        var estado = estadoOperativo?.Trim() ?? "";
        var nuevoEstado = EstadosOperativos.Contains(estado) ? Normalizar(estado) : null;
        if (nuevoEstado == null)
        {
            return ServiceResult<VehiculoDto>.BadRequest("Estado operativo inválido.");
        }

        try
        {
            using var connection = AbrirConexion();

            var existe = await connection.ExecuteScalarAsync<bool>(
                "SELECT EXISTS(SELECT 1 FROM vehiculos WHERE vehiculo_id = @Id)",
                new { Id = id });
            if (!existe)
            {
                return ServiceResult<VehiculoDto>.NotFound("Vehículo no encontrado.");
            }

            var enProceso = await connection.ExecuteScalarAsync<bool>(@"
                SELECT EXISTS(
                    SELECT 1 FROM vehiculo_mantenimientos
                    WHERE vehiculo_id = @Id AND estado = 'En proceso'
                      AND eliminado_en IS NULL)",
                new { Id = id });

            if (enProceso && !string.Equals(nuevoEstado, "Mantenimiento", StringComparison.OrdinalIgnoreCase))
            {
                return ServiceResult<VehiculoDto>.BadRequest(
                    "Hay un mantenimiento en proceso; finalízalo antes de cambiar el estado operativo.");
            }

            await connection.ExecuteAsync(
                "UPDATE vehiculos SET estado_operativo = @Estado, updated_at = CURRENT_TIMESTAMP WHERE vehiculo_id = @Id",
                new { Estado = nuevoEstado, Id = id });

            return await GetByIdAsync(id);
        }
        catch (Exception ex)
        {
            return ServiceResult<VehiculoDto>.Internal($"Error al cambiar estado operativo: {ex.Message}");
        }
    }

    public Task<ServiceResult> DeleteAsync(int id) => DeleteInternalAsync(id);

    private async Task<ServiceResult> DeleteInternalAsync(int id)
    {
        var result = await ChangeEstadoAsync(id, "Inactivo");
        return result.IsSuccess
            ? ServiceResult.Success()
            : ServiceResult.Failure(result.Error ?? "No se pudo desactivar el vehículo.", result.StatusCode);
    }

    // ── Mantenimientos ───────────────────────────────────────────────────────
    public async Task<ServiceResult<List<VehiculoMantenimientoDto>>> GetMantenimientosAsync(int vehiculoId, bool incluirEliminados = false)
    {
        try
        {
            using var connection = AbrirConexion();
            var filtro = incluirEliminados ? "m.eliminado_en IS NOT NULL" : "m.eliminado_en IS NULL";
            var items = (await connection.QueryAsync<VehiculoMantenimientoDto>($@"
                SELECT m.*, tl.nombre AS taller_nombre
                FROM vehiculo_mantenimientos m
                LEFT JOIN cat_talleres tl ON tl.taller_id = m.taller_id
                WHERE m.vehiculo_id = @Id AND {filtro}
                ORDER BY m.fecha_ingreso DESC, m.mantenimiento_id DESC",
                new { Id = vehiculoId })).ToList();

            return ServiceResult<List<VehiculoMantenimientoDto>>.Success(items);
        }
        catch (Exception ex)
        {
            return ServiceResult<List<VehiculoMantenimientoDto>>.Internal($"Error al listar mantenimientos: {ex.Message}");
        }
    }

    public async Task<ServiceResult> AsignarMantenimientoAsync(AsignarMantenimientoDto dto)
    {
        if (dto.VehiculoId <= 0)
        {
            return ServiceResult.BadRequest("El vehículo es obligatorio.");
        }

        if (!dto.PilotoUsuarioId.HasValue || dto.PilotoUsuarioId.Value == Guid.Empty)
        {
            return ServiceResult.BadRequest("El piloto es obligatorio.");
        }

        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var existeVehiculo = await connection.ExecuteScalarAsync<bool>(
                "SELECT EXISTS(SELECT 1 FROM vehiculos WHERE vehiculo_id = @Id)",
                new { Id = dto.VehiculoId }, transaction);
            if (!existeVehiculo)
            {
                return ServiceResult.NotFound("Vehículo no encontrado.");
            }

            var pilotoActivo = await connection.ExecuteScalarAsync<bool>(
                "SELECT EXISTS(SELECT 1 FROM usuarios WHERE usuario_id = @Id AND estado = TRUE)",
                new { Id = dto.PilotoUsuarioId.Value }, transaction);
            if (!pilotoActivo)
            {
                return ServiceResult.BadRequest("El piloto seleccionado no está activo.");
            }

            var fechaProgramada = (dto.FechaProgramada ?? DateTime.Today).Date;
            var tipoServicio = string.IsNullOrWhiteSpace(dto.Tipo) ? "Mantenimiento" : dto.Tipo.Trim();

            var asignacionId = await connection.QuerySingleAsync<int>(@"
                INSERT INTO asignaciones_mantenimiento
                    (vehiculo_id, piloto_usuario_id, asignado_por_id, tipo_servicio,
                     fecha_programada, observaciones, aceptada, created_at)
                VALUES
                    (@VehiculoId, @PilotoUsuarioId, @AsignadoPorId, @TipoServicio,
                     @FechaProgramada, @Observaciones, FALSE, CURRENT_TIMESTAMP)
                RETURNING asignacion_id;",
                new
                {
                    dto.VehiculoId,
                    PilotoUsuarioId = dto.PilotoUsuarioId.Value,
                    AsignadoPorId = _currentUser.UsuarioId == Guid.Empty ? (Guid?)null : _currentUser.UsuarioId,
                    TipoServicio = tipoServicio,
                    FechaProgramada = fechaProgramada,
                    Observaciones = Limpiar(dto.Observacion)
                }, transaction);

            var unidad = await ObtenerTipoYNumeroUnidadAsync(connection, transaction, dto.VehiculoId);
            var mensaje = $"Se te asignó una tarea para llevar unidad {unidad} al taller el {fechaProgramada:dd/MM/yyyy}.";
            await NotificacionWriter.InsertarAsync(
                connection, transaction, dto.PilotoUsuarioId.Value,
                "mantenimiento_asignado", "Unidad asignada a servicio",
                mensaje, "vehiculos", asignacionId, $"asig:{asignacionId}");

            transaction.Commit();
            return ServiceResult.Success();
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult.Internal($"Error al asignar mantenimiento: {ex.Message}");
        }
    }

    public async Task<ServiceResult<AsignacionMantenimientoDto>> GetAsignacionAsync(int id)
    {
        try
        {
            using var connection = AbrirConexion();
            var asignacion = await connection.QueryFirstOrDefaultAsync<AsignacionMantenimientoDto>(
                $"{AsignacionSelect} WHERE a.asignacion_id = @Id", new { Id = id });

            if (asignacion == null)
            {
                return ServiceResult<AsignacionMantenimientoDto>.NotFound("Asignación no encontrada.");
            }

            if (!_currentUser.EsAdmin && _currentUser.UsuarioId != asignacion.PilotoUsuarioId)
            {
                return ServiceResult<AsignacionMantenimientoDto>.Forbidden("No tienes acceso a esta asignación.");
            }

            CompletarEtiquetaUnidad(asignacion);
            return ServiceResult<AsignacionMantenimientoDto>.Success(asignacion);
        }
        catch (Exception ex)
        {
            return ServiceResult<AsignacionMantenimientoDto>.Internal($"Error al obtener la asignación: {ex.Message}");
        }
    }

    public async Task<ServiceResult> AceptarAsignacionAsync(int id)
    {
        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var asignacion = await connection.QueryFirstOrDefaultAsync<AsignacionRow>(@"
                SELECT asignacion_id, vehiculo_id, piloto_usuario_id, tipo_servicio,
                       fecha_programada, aceptada, mantenimiento_id
                FROM asignaciones_mantenimiento
                WHERE asignacion_id = @Id",
                new { Id = id }, transaction);

            if (asignacion == null)
            {
                return ServiceResult.NotFound("Asignación no encontrada.");
            }

            if (!_currentUser.EsAdmin && _currentUser.UsuarioId != asignacion.PilotoUsuarioId)
            {
                return ServiceResult.Forbidden("Solo el usuario asignado puede aceptar esta tarea.");
            }

            if (asignacion.MantenimientoId.HasValue)
            {
                return ServiceResult.BadRequest("La tarea ya fue completada con una hoja de mantenimiento.");
            }

            if (!asignacion.Aceptada)
            {
                await connection.ExecuteAsync(@"
                    UPDATE asignaciones_mantenimiento
                    SET aceptada = TRUE, aceptada_en = CURRENT_TIMESTAMP
                    WHERE asignacion_id = @Id", new { Id = id }, transaction);

                await connection.ExecuteAsync(@"
                    UPDATE notificaciones SET leida = TRUE
                    WHERE usuario_id = @PilotoUsuarioId
                      AND tipo = 'mantenimiento_asignado'
                      AND entidad_id = @Id",
                    new { Id = id, PilotoUsuarioId = asignacion.PilotoUsuarioId }, transaction);

                var nombre = await ObtenerNombreUsuarioAsync(connection, transaction, asignacion.PilotoUsuarioId);
                var unidad = await ObtenerTipoYNumeroUnidadAsync(connection, transaction, asignacion.VehiculoId);
                var mensaje = $"{nombre} aceptó la tarea de llevar la unidad {unidad} al taller ({asignacion.FechaProgramada:dd/MM/yyyy}).";

                var admins = (await connection.QueryAsync<Guid>(@"
                    SELECT DISTINCT u.usuario_id
                    FROM usuarios u
                    JOIN usuario_roles ur ON ur.usuario_id = u.usuario_id
                    JOIN roles r ON r.rol_id = ur.rol_id
                    WHERE u.estado = TRUE
                      AND LOWER(r.nombre) IN ('admin', 'administrador')",
                    transaction: transaction)).ToList();

                foreach (var adminId in admins)
                {
                    await NotificacionWriter.InsertarAsync(
                        connection, transaction, adminId,
                        "mantenimiento_aceptado", "Tarea de mantenimiento aceptada",
                        mensaje, "vehiculos", id, $"asig_acc:{id}:{adminId}");
                }
            }

            transaction.Commit();
            return ServiceResult.Success();
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult.Internal($"Error al aceptar la asignación: {ex.Message}");
        }
    }

    public async Task<ServiceResult<List<AsignacionMantenimientoDto>>> GetAsignacionesAsync()
    {
        try
        {
            using var connection = AbrirConexion();
            var sql = AsignacionSelect;
            var parametros = new DynamicParameters();

            if (!_currentUser.EsAdmin)
            {
                sql += " WHERE a.piloto_usuario_id = @UsuarioId";
                parametros.Add("UsuarioId", _currentUser.UsuarioId);
            }

            sql += " ORDER BY a.fecha_programada DESC, a.asignacion_id DESC";

            var items = (await connection.QueryAsync<AsignacionMantenimientoDto>(sql, parametros)).ToList();

            foreach (var item in items)
            {
                CompletarEtiquetaUnidad(item);
            }

            return ServiceResult<List<AsignacionMantenimientoDto>>.Success(items);
        }
        catch (Exception ex)
        {
            return ServiceResult<List<AsignacionMantenimientoDto>>.Internal(
                $"Error al listar las asignaciones: {ex.Message}");
        }
    }

    public async Task<ServiceResult<AsignacionMantenimientoDto>> ReenviarAsignacionAsync(int id)
    {
        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var asignacion = await connection.QueryFirstOrDefaultAsync<AsignacionRow>(@"
                SELECT asignacion_id, vehiculo_id, piloto_usuario_id, tipo_servicio,
                       fecha_programada, aceptada, mantenimiento_id
                FROM asignaciones_mantenimiento
                WHERE asignacion_id = @Id",
                new { Id = id }, transaction);

            if (asignacion == null)
            {
                return ServiceResult<AsignacionMantenimientoDto>.NotFound("Asignación no encontrada.");
            }

            if (asignacion.MantenimientoId.HasValue)
            {
                return ServiceResult<AsignacionMantenimientoDto>.BadRequest(
                    "La tarea ya fue completada con una hoja de mantenimiento.");
            }

            await connection.ExecuteAsync(@"
                UPDATE asignaciones_mantenimiento
                SET reactivada_en = CURRENT_TIMESTAMP
                WHERE asignacion_id = @Id", new { Id = id }, transaction);

            var unidad = await ObtenerTipoYNumeroUnidadAsync(connection, transaction, asignacion.VehiculoId);
            var mensaje = $"Se te reenvió la tarea para llevar la unidad {unidad} al taller el {asignacion.FechaProgramada:dd/MM/yyyy}.";
            var claveUnica = $"asig_reenvio:{id}:{DateTime.UtcNow.Ticks}";
            await NotificacionWriter.InsertarAsync(
                connection, transaction, asignacion.PilotoUsuarioId,
                "mantenimiento_asignado", "Unidad asignada a servicio",
                mensaje, "vehiculos", id, claveUnica);

            var actualizada = await connection.QueryFirstOrDefaultAsync<AsignacionMantenimientoDto>(
                $"{AsignacionSelect} WHERE a.asignacion_id = @Id", new { Id = id }, transaction);

            transaction.Commit();

            if (actualizada == null)
            {
                return ServiceResult<AsignacionMantenimientoDto>.NotFound("Asignación no encontrada.");
            }

            CompletarEtiquetaUnidad(actualizada);
            return ServiceResult<AsignacionMantenimientoDto>.Success(actualizada);
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult<AsignacionMantenimientoDto>.Internal(
                $"Error al reenviar la asignación: {ex.Message}");
        }
    }

    public async Task<ServiceResult> EliminarAsignacionAsync(int id)
    {
        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var existe = await connection.ExecuteScalarAsync<bool>(
                "SELECT EXISTS(SELECT 1 FROM asignaciones_mantenimiento WHERE asignacion_id = @Id)",
                new { Id = id }, transaction);
            if (!existe)
            {
                return ServiceResult.NotFound("Asignación no encontrada.");
            }

            await connection.ExecuteAsync(@"
                DELETE FROM notificaciones
                WHERE entidad_id = @Id
                  AND tipo IN ('mantenimiento_asignado', 'mantenimiento_aceptado')
                  AND (LOWER(COALESCE(modulo, '')) LIKE 'vehic%'
                       OR LOWER(COALESCE(modulo, '')) LIKE '%manten%')
                  AND (clave_unica LIKE 'asig:%'
                       OR clave_unica LIKE 'asig_acc:%'
                       OR clave_unica LIKE 'asig_reenvio:%')",
                new { Id = id }, transaction);

            await connection.ExecuteAsync(
                "DELETE FROM asignaciones_mantenimiento WHERE asignacion_id = @Id",
                new { Id = id }, transaction);

            transaction.Commit();
            return ServiceResult.Success();
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult.Internal($"Error al eliminar la asignación: {ex.Message}");
        }
    }

    public async Task<ServiceResult<VehiculoMantenimientoDto>> CreateMantenimientoAsync(
        int vehiculoId, VehiculoMantenimientoCreateDto dto)
    {
        var validacion = ValidarMantenimiento(dto);
        if (validacion != null)
        {
            return ServiceResult<VehiculoMantenimientoDto>.BadRequest(validacion);
        }

        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var existe = await connection.ExecuteScalarAsync<bool>(
                "SELECT EXISTS(SELECT 1 FROM vehiculos WHERE vehiculo_id = @Id)",
                new { Id = vehiculoId }, transaction);
            if (!existe)
            {
                return ServiceResult<VehiculoMantenimientoDto>.NotFound("Vehículo no encontrado.");
            }

            var id = await connection.QuerySingleAsync<int>(@"
                INSERT INTO vehiculo_mantenimientos
                    (vehiculo_id, taller_id, tipo, fecha_ingreso, fecha_retorno, kilometraje,
                     descripcion, costo, estado,
                     combustible_entrada, combustible_salida,
                     pedales_clutch, pedales_frenos, pedales_acelerador,
                     aceite_motor, estado_bateria, nivel_refrigerante, sistema_direccion,
                     torreta_luces, sirena_bocina,
                     espejo_izquierdo, espejo_derecho, calavera_izquierda, calavera_derecha,
                     faro_izquierdo, faro_derecho, recomendaciones,
                     piloto_permanente, piloto_voluntario, escuadra, horario_turno,
                     jefe_servicio, firma_piloto, firma_jefe_servicio,
                     tipo_aceite, kilometraje_proximo_cambio_aceite,
                     kilometraje_proximo_servicio, fecha_siguiente_mantenimiento,
                     created_at, updated_at)
                VALUES
                    (@VehiculoId, @TallerId, @Tipo, @FechaIngreso, @FechaRetorno, @Kilometraje,
                     @Descripcion, @Costo, @Estado,
                     @CombustibleEntrada, @CombustibleSalida,
                     @PedalesClutch, @PedalesFrenos, @PedalesAcelerador,
                     @AceiteMotor, @EstadoBateria, @NivelRefrigerante, @SistemaDireccion,
                     @TorretaLuces, @SirenaBocina,
                     @EspejoIzquierdo, @EspejoDerecho, @CalaveraIzquierda, @CalaveraDerecha,
                     @FaroIzquierdo, @FaroDerecho, @Recomendaciones,
                     @PilotoPermanente, @PilotoVoluntario, @Escuadra, @HorarioTurno,
                     @JefeServicio, @FirmaPiloto, @FirmaJefeServicio,
                     @TipoAceite, @KilometrajeProximoCambioAceite,
                     @KilometrajeProximoServicio, @FechaSiguienteMantenimiento,
                     CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING mantenimiento_id;",
                new
                {
                    VehiculoId = vehiculoId,
                    dto.TallerId,
                    Tipo = Normalizar(dto.Tipo),
                    FechaIngreso = dto.FechaIngreso.Date,
                    FechaRetorno = dto.FechaRetorno?.Date,
                    dto.Kilometraje,
                    Descripcion = Limpiar(dto.Descripcion),
                    dto.Costo,
                    Estado = Normalizar(dto.Estado),
                    CombustibleEntrada = Limpiar(dto.CombustibleEntrada),
                    CombustibleSalida = Limpiar(dto.CombustibleSalida),
                    PedalesClutch = Limpiar(dto.PedalesClutch),
                    PedalesFrenos = Limpiar(dto.PedalesFrenos),
                    PedalesAcelerador = Limpiar(dto.PedalesAcelerador),
                    AceiteMotor = Limpiar(dto.AceiteMotor),
                    EstadoBateria = Limpiar(dto.EstadoBateria),
                    NivelRefrigerante = Limpiar(dto.NivelRefrigerante),
                    SistemaDireccion = Limpiar(dto.SistemaDireccion),
                    TorretaLuces = Limpiar(dto.TorretaLuces),
                    SirenaBocina = Limpiar(dto.SirenaBocina),
                    EspejoIzquierdo = Limpiar(dto.EspejoIzquierdo),
                    EspejoDerecho = Limpiar(dto.EspejoDerecho),
                    CalaveraIzquierda = Limpiar(dto.CalaveraIzquierda),
                    CalaveraDerecha = Limpiar(dto.CalaveraDerecha),
                    FaroIzquierdo = Limpiar(dto.FaroIzquierdo),
                    FaroDerecho = Limpiar(dto.FaroDerecho),
                    Recomendaciones = Limpiar(dto.Recomendaciones),
                    PilotoPermanente = Limpiar(dto.PilotoPermanente),
                    PilotoVoluntario = Limpiar(dto.PilotoVoluntario),
                    Escuadra = Limpiar(dto.Escuadra),
                    HorarioTurno = Limpiar(dto.HorarioTurno),
                    JefeServicio = Limpiar(dto.JefeServicio),
                    FirmaPiloto = Limpiar(dto.FirmaPiloto),
                    FirmaJefeServicio = Limpiar(dto.FirmaJefeServicio),
                    TipoAceite = Limpiar(dto.TipoAceite),
                    dto.KilometrajeProximoCambioAceite,
                    dto.KilometrajeProximoServicio,
                    FechaSiguienteMantenimiento = dto.FechaSiguienteMantenimiento?.Date
                }, transaction);

            await SincronizarOdometroAsync(connection, transaction, vehiculoId, dto.Kilometraje);
            await VincularAsignacionAsync(connection, transaction, vehiculoId, dto.FechaIngreso, id, _currentUser.UsuarioId, dto.MotivoTardanza, dto.DiasAtraso);
            await RecalcularEstadoOperativoAsync(connection, transaction, vehiculoId);
            transaction.Commit();

            var creado = await connection.QueryFirstOrDefaultAsync<VehiculoMantenimientoDto>(@"
                SELECT m.*, tl.nombre AS taller_nombre
                FROM vehiculo_mantenimientos m
                LEFT JOIN cat_talleres tl ON tl.taller_id = m.taller_id
                WHERE m.mantenimiento_id = @Id", new { Id = id });

            return ServiceResult<VehiculoMantenimientoDto>.Success(creado!);
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult<VehiculoMantenimientoDto>.Internal($"Error al registrar mantenimiento: {ex.Message}");
        }
    }

    public async Task<ServiceResult<VehiculoMantenimientoDto>> UpdateMantenimientoAsync(
        int id, VehiculoMantenimientoCreateDto dto)
    {
        var validacion = ValidarMantenimiento(dto);
        if (validacion != null)
        {
            return ServiceResult<VehiculoMantenimientoDto>.BadRequest(validacion);
        }

        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var vehiculoId = await connection.QueryFirstOrDefaultAsync<int?>(
                "SELECT vehiculo_id FROM vehiculo_mantenimientos WHERE mantenimiento_id = @Id",
                new { Id = id }, transaction);
            if (!vehiculoId.HasValue)
            {
                return ServiceResult<VehiculoMantenimientoDto>.NotFound("Mantenimiento no encontrado.");
            }

            await connection.ExecuteAsync(@"
                UPDATE vehiculo_mantenimientos SET
                    taller_id = @TallerId,
                    tipo = @Tipo,
                    fecha_ingreso = @FechaIngreso,
                    fecha_retorno = @FechaRetorno,
                    kilometraje = @Kilometraje,
                    descripcion = @Descripcion,
                    costo = @Costo,
                    estado = @Estado,
                    combustible_entrada = @CombustibleEntrada,
                    combustible_salida = @CombustibleSalida,
                    pedales_clutch = @PedalesClutch,
                    pedales_frenos = @PedalesFrenos,
                    pedales_acelerador = @PedalesAcelerador,
                    aceite_motor = @AceiteMotor,
                    estado_bateria = @EstadoBateria,
                    nivel_refrigerante = @NivelRefrigerante,
                    sistema_direccion = @SistemaDireccion,
                    torreta_luces = @TorretaLuces,
                    sirena_bocina = @SirenaBocina,
                    espejo_izquierdo = @EspejoIzquierdo,
                    espejo_derecho = @EspejoDerecho,
                    calavera_izquierda = @CalaveraIzquierda,
                    calavera_derecha = @CalaveraDerecha,
                    faro_izquierdo = @FaroIzquierdo,
                    faro_derecho = @FaroDerecho,
                    recomendaciones = @Recomendaciones,
                    piloto_permanente = @PilotoPermanente,
                    piloto_voluntario = @PilotoVoluntario,
                    escuadra = @Escuadra,
                    horario_turno = @HorarioTurno,
                    jefe_servicio = @JefeServicio,
                    firma_piloto = @FirmaPiloto,
                    firma_jefe_servicio = @FirmaJefeServicio,
                    tipo_aceite = @TipoAceite,
                    kilometraje_proximo_cambio_aceite = @KilometrajeProximoCambioAceite,
                    kilometraje_proximo_servicio = @KilometrajeProximoServicio,
                    fecha_siguiente_mantenimiento = @FechaSiguienteMantenimiento,
                    updated_at = CURRENT_TIMESTAMP
                WHERE mantenimiento_id = @Id",
                new
                {
                    Id = id,
                    dto.TallerId,
                    Tipo = Normalizar(dto.Tipo),
                    FechaIngreso = dto.FechaIngreso.Date,
                    FechaRetorno = dto.FechaRetorno?.Date,
                    dto.Kilometraje,
                    Descripcion = Limpiar(dto.Descripcion),
                    dto.Costo,
                    Estado = Normalizar(dto.Estado),
                    CombustibleEntrada = Limpiar(dto.CombustibleEntrada),
                    CombustibleSalida = Limpiar(dto.CombustibleSalida),
                    PedalesClutch = Limpiar(dto.PedalesClutch),
                    PedalesFrenos = Limpiar(dto.PedalesFrenos),
                    PedalesAcelerador = Limpiar(dto.PedalesAcelerador),
                    AceiteMotor = Limpiar(dto.AceiteMotor),
                    EstadoBateria = Limpiar(dto.EstadoBateria),
                    NivelRefrigerante = Limpiar(dto.NivelRefrigerante),
                    SistemaDireccion = Limpiar(dto.SistemaDireccion),
                    TorretaLuces = Limpiar(dto.TorretaLuces),
                    SirenaBocina = Limpiar(dto.SirenaBocina),
                    EspejoIzquierdo = Limpiar(dto.EspejoIzquierdo),
                    EspejoDerecho = Limpiar(dto.EspejoDerecho),
                    CalaveraIzquierda = Limpiar(dto.CalaveraIzquierda),
                    CalaveraDerecha = Limpiar(dto.CalaveraDerecha),
                    FaroIzquierdo = Limpiar(dto.FaroIzquierdo),
                    FaroDerecho = Limpiar(dto.FaroDerecho),
                    Recomendaciones = Limpiar(dto.Recomendaciones),
                    PilotoPermanente = Limpiar(dto.PilotoPermanente),
                    PilotoVoluntario = Limpiar(dto.PilotoVoluntario),
                    Escuadra = Limpiar(dto.Escuadra),
                    HorarioTurno = Limpiar(dto.HorarioTurno),
                    JefeServicio = Limpiar(dto.JefeServicio),
                    FirmaPiloto = Limpiar(dto.FirmaPiloto),
                    FirmaJefeServicio = Limpiar(dto.FirmaJefeServicio),
                    TipoAceite = Limpiar(dto.TipoAceite),
                    dto.KilometrajeProximoCambioAceite,
                    dto.KilometrajeProximoServicio,
                    FechaSiguienteMantenimiento = dto.FechaSiguienteMantenimiento?.Date
                }, transaction);

            await SincronizarOdometroAsync(connection, transaction, vehiculoId.Value, dto.Kilometraje);
            await RecalcularEstadoOperativoAsync(connection, transaction, vehiculoId.Value);
            transaction.Commit();

            var actualizado = await connection.QueryFirstOrDefaultAsync<VehiculoMantenimientoDto>(@"
                SELECT m.*, tl.nombre AS taller_nombre
                FROM vehiculo_mantenimientos m
                LEFT JOIN cat_talleres tl ON tl.taller_id = m.taller_id
                WHERE m.mantenimiento_id = @Id", new { Id = id });

            return ServiceResult<VehiculoMantenimientoDto>.Success(actualizado!);
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult<VehiculoMantenimientoDto>.Internal($"Error al actualizar mantenimiento: {ex.Message}");
        }
    }

    public async Task<ServiceResult<VehiculoDto>> FinalizarMantenimientoAsync(int id)
    {
        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var vehiculoId = await connection.QueryFirstOrDefaultAsync<int?>(
                "SELECT vehiculo_id FROM vehiculo_mantenimientos WHERE mantenimiento_id = @Id AND eliminado_en IS NULL",
                new { Id = id }, transaction);
            if (!vehiculoId.HasValue)
            {
                return ServiceResult<VehiculoDto>.NotFound("Mantenimiento no encontrado.");
            }

            await connection.ExecuteAsync(@"
                UPDATE vehiculo_mantenimientos SET
                    estado = 'Finalizado',
                    fecha_retorno = COALESCE(fecha_retorno, CURRENT_DATE),
                    updated_at = CURRENT_TIMESTAMP
                WHERE mantenimiento_id = @Id",
                new { Id = id }, transaction);

            await RecalcularEstadoOperativoAsync(connection, transaction, vehiculoId.Value);
            transaction.Commit();

            return await GetByIdAsync(vehiculoId.Value);
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult<VehiculoDto>.Internal($"Error al finalizar mantenimiento: {ex.Message}");
        }
    }

    public async Task<ServiceResult> DeleteMantenimientoAsync(int id)
    {
        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var vehiculoId = await connection.QueryFirstOrDefaultAsync<int?>(
                "SELECT vehiculo_id FROM vehiculo_mantenimientos WHERE mantenimiento_id = @Id",
                new { Id = id }, transaction);
            if (!vehiculoId.HasValue)
            {
                return ServiceResult.NotFound("Mantenimiento no encontrado.");
            }

            await connection.ExecuteAsync(
                "UPDATE vehiculo_mantenimientos SET eliminado_en = CURRENT_TIMESTAMP WHERE mantenimiento_id = @Id",
                new { Id = id }, transaction);

            await RecalcularEstadoOperativoAsync(connection, transaction, vehiculoId.Value);
            transaction.Commit();

            return ServiceResult.Success();
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult.Internal($"Error al eliminar mantenimiento: {ex.Message}");
        }
    }

    public async Task<ServiceResult> ReactivarMantenimientoAsync(int id)
    {
        using var connection = AbrirConexion();
        using var transaction = connection.BeginTransaction();

        try
        {
            var vehiculoId = await connection.QueryFirstOrDefaultAsync<int?>(
                "SELECT vehiculo_id FROM vehiculo_mantenimientos WHERE mantenimiento_id = @Id",
                new { Id = id }, transaction);
            if (!vehiculoId.HasValue)
            {
                return ServiceResult.NotFound("Mantenimiento no encontrado.");
            }

            await connection.ExecuteAsync(
                "UPDATE vehiculo_mantenimientos SET eliminado_en = NULL WHERE mantenimiento_id = @Id AND eliminado_en IS NOT NULL",
                new { Id = id }, transaction);

            await RecalcularEstadoOperativoAsync(connection, transaction, vehiculoId.Value);
            transaction.Commit();

            return ServiceResult.Success();
        }
        catch (Exception ex)
        {
            try { transaction.Rollback(); } catch { }
            return ServiceResult.Internal($"Error al reactivar mantenimiento: {ex.Message}");
        }
    }

    // ── Sincronización con Donaciones e Inventario ───────────────────────────
    private static async Task SincronizarDonacionEInventarioAsync(
        DbConnection connection, DbTransaction transaction, int vehiculoId, VehiculoCreateDto dto)
    {
        var vinculos = await connection.QueryFirstOrDefaultAsync<VinculosRow>(@"
            SELECT v.donacion_id, i.item_id
            FROM vehiculos v
            LEFT JOIN inventario_items i ON i.vehiculo_id = v.vehiculo_id
            WHERE v.vehiculo_id = @Id", new { Id = vehiculoId }, transaction);

        var tipoNombre = await connection.QueryFirstOrDefaultAsync<string?>(
            "SELECT nombre FROM cat_tipos_vehiculo WHERE tipo_vehiculo_id = @Id",
            new { Id = dto.TipoId }, transaction);

        var categoriaInvId = await connection.QueryFirstOrDefaultAsync<int?>(
            "SELECT categoria_inv_id FROM cat_categorias_inventario WHERE nombre = 'Vehículos' LIMIT 1",
            transaction: transaction);

        if (!categoriaInvId.HasValue)
        {
            categoriaInvId = await connection.QuerySingleAsync<int>(@"
                INSERT INTO cat_categorias_inventario (nombre, descripcion)
                VALUES ('Vehículos', 'Vehículos de la subestación')
                ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre
                RETURNING categoria_inv_id;", transaction: transaction);
        }

        var esDonado = string.Equals(dto.Origen, "Donado", StringComparison.OrdinalIgnoreCase);
        var nombre = ConstruirNombre(tipoNombre, dto);
        var estadoInv = string.Equals(dto.Estado, "Inactivo", StringComparison.OrdinalIgnoreCase) ? "Baja" : "Activo";

        int? donacionId = vinculos?.DonacionId;
        string? nombreDonante = null;
        string? noRecibo = null;

        if (esDonado)
        {
            nombreDonante = string.IsNullOrWhiteSpace(dto.Donante) ? "Donante no especificado" : dto.Donante.Trim();
            DateTime? fechaDonacion = dto.FechaDonacion?.Date;
            var fechaEfectiva = fechaDonacion ?? DateTime.Today;

            if (donacionId.HasValue)
            {
                noRecibo = string.IsNullOrWhiteSpace(dto.NoReciboDonacion)
                    ? await connection.QueryFirstOrDefaultAsync<string?>(
                        "SELECT no_recibo FROM donaciones WHERE donacion_id = @Id",
                        new { Id = donacionId.Value }, transaction)
                    : dto.NoReciboDonacion.Trim();

                await connection.ExecuteAsync(@"
                    UPDATE donaciones SET
                        fecha = COALESCE(@Fecha, fecha),
                        no_recibo = @NoRecibo,
                        donante = @Donante,
                        dpi_nit = COALESCE(@DpiNit, dpi_nit),
                        telefono = COALESCE(@Telefono, telefono),
                        tipo = 'Material',
                        categoria = 'Vehículos',
                        descripcion = @Descripcion,
                        monto = @Monto,
                        estado = 'Confirmado',
                        updated_at = CURRENT_TIMESTAMP
                    WHERE donacion_id = @Id",
                    new
                    {
                        Fecha = fechaDonacion,
                        NoRecibo = noRecibo ?? $"VEH-{donacionId.Value}",
                        Donante = nombreDonante,
                        dto.DpiNit,
                        dto.Telefono,
                        Descripcion = nombre,
                        Monto = dto.ValorUnitario,
                        Id = donacionId.Value
                    }, transaction);

                noRecibo ??= $"VEH-{donacionId.Value}";
            }
            else
            {
                noRecibo = string.IsNullOrWhiteSpace(dto.NoReciboDonacion)
                    ? $"VEH-{GuatemalaTime.Now:yyyyMMddHHmmss}-{vehiculoId}"
                    : dto.NoReciboDonacion.Trim();

                var existeRecibo = await connection.ExecuteScalarAsync<bool>(
                    "SELECT EXISTS(SELECT 1 FROM donaciones WHERE no_recibo = @NoRecibo)",
                    new { NoRecibo = noRecibo }, transaction);
                if (existeRecibo)
                {
                    noRecibo = $"{noRecibo}-{vehiculoId}";
                }

                donacionId = await connection.QuerySingleAsync<int>(@"
                    INSERT INTO donaciones
                        (fecha, no_recibo, donante, dpi_nit, telefono, tipo, categoria,
                         descripcion, monto, estado, created_at, updated_at)
                    VALUES
                        (@Fecha, @NoRecibo, @Donante, @DpiNit, @Telefono, 'Material', 'Vehículos',
                         @Descripcion, @Monto, 'Confirmado', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    RETURNING donacion_id;",
                    new
                    {
                        Fecha = fechaEfectiva,
                        NoRecibo = noRecibo,
                        Donante = nombreDonante,
                        dto.DpiNit,
                        dto.Telefono,
                        Descripcion = nombre,
                        Monto = dto.ValorUnitario
                    }, transaction);
            }

            await connection.ExecuteAsync(
                "UPDATE vehiculos SET donacion_id = @DonacionId WHERE vehiculo_id = @Id",
                new { DonacionId = donacionId.Value, Id = vehiculoId }, transaction);

            await DonacionLibroHelper.UpsertMovimientoVehiculoAsync(
                connection, transaction, vehiculoId, fechaEfectiva,
                $"Donación de vehículo: {nombre}", dto.ValorUnitario, donacionId, noRecibo);
        }
        else if (donacionId.HasValue)
        {
            await DonacionLibroHelper.DeleteMovimientoVehiculoAsync(connection, transaction, vehiculoId);

            await connection.ExecuteAsync(
                "UPDATE inventario_items SET donacion_id = NULL WHERE donacion_id = @Id",
                new { Id = donacionId.Value }, transaction);
            await connection.ExecuteAsync(
                "DELETE FROM donaciones WHERE donacion_id = @Id",
                new { Id = donacionId.Value }, transaction);
            await connection.ExecuteAsync(
                "UPDATE vehiculos SET donacion_id = NULL WHERE vehiculo_id = @Id",
                new { Id = vehiculoId }, transaction);

            donacionId = null;
        }

        var itemId = vinculos?.ItemId;

        if (!itemId.HasValue && !string.IsNullOrWhiteSpace(dto.Codigo))
        {
            itemId = await connection.QueryFirstOrDefaultAsync<int?>(
                "SELECT item_id FROM inventario_items WHERE codigo_barras = @Codigo AND vehiculo_id IS NULL LIMIT 1",
                new { Codigo = dto.Codigo.Trim() }, transaction);
        }

        if (itemId.HasValue)
        {
            await connection.ExecuteAsync(@"
                UPDATE inventario_items SET
                    categoria_inv_id = @CategoriaInvId,
                    codigo_barras = @CodigoBarras,
                    nombre = @Nombre,
                    stock_actual = 1,
                    unidad_medida = 'Unidad',
                    valor_unitario = @ValorUnitario,
                    estado = @Estado,
                    fecha_baja = CASE WHEN @Estado = 'Baja' THEN CURRENT_DATE ELSE NULL END,
                    ubicacion = @Ubicacion,
                    origen = @Origen,
                    donacion_id = @DonacionId,
                    nombre_donante = @NombreDonante,
                    no_recibo = @NoRecibo,
                    vehiculo_id = @VehiculoId
                WHERE item_id = @ItemId",
                new
                {
                    ItemId = itemId.Value,
                    CategoriaInvId = categoriaInvId.Value,
                    CodigoBarras = string.IsNullOrWhiteSpace(dto.Codigo) ? null : dto.Codigo.Trim(),
                    Nombre = nombre,
                    ValorUnitario = dto.ValorUnitario,
                    Estado = estadoInv,
                    Ubicacion = string.IsNullOrWhiteSpace(dto.Ubicacion) ? null : dto.Ubicacion.Trim(),
                    Origen = esDonado ? "Donado" : "Compra Propia",
                    DonacionId = donacionId,
                    NombreDonante = nombreDonante,
                    NoRecibo = noRecibo,
                    VehiculoId = vehiculoId
                }, transaction);
        }
        else
        {
            itemId = await connection.QuerySingleAsync<int>(@"
                INSERT INTO inventario_items
                    (categoria_inv_id, codigo_barras, nombre, stock_actual, stock_minimo,
                     unidad_medida, valor_unitario, estado, ubicacion, es_central,
                     donacion_id, origen, nombre_donante, no_recibo, vehiculo_id, created_at)
                VALUES
                    (@CategoriaInvId, @CodigoBarras, @Nombre, 1, 0,
                     'Unidad', @ValorUnitario, @Estado, @Ubicacion, FALSE,
                     @DonacionId, @Origen, @NombreDonante, @NoRecibo, @VehiculoId, CURRENT_TIMESTAMP)
                RETURNING item_id;",
                new
                {
                    CategoriaInvId = categoriaInvId.Value,
                    CodigoBarras = string.IsNullOrWhiteSpace(dto.Codigo) ? null : dto.Codigo.Trim(),
                    Nombre = nombre,
                    ValorUnitario = dto.ValorUnitario,
                    Estado = estadoInv,
                    Ubicacion = string.IsNullOrWhiteSpace(dto.Ubicacion) ? null : dto.Ubicacion.Trim(),
                    Origen = esDonado ? "Donado" : "Compra Propia",
                    DonacionId = donacionId,
                    NombreDonante = nombreDonante,
                    NoRecibo = noRecibo,
                    VehiculoId = vehiculoId
                }, transaction);

            var tipoEntrada = await connection.QueryFirstOrDefaultAsync<int?>(
                "SELECT tipo_mov_id FROM cat_tipos_movimiento WHERE codigo = 'ENTRADA' LIMIT 1",
                transaction: transaction);
            if (tipoEntrada.HasValue)
            {
                await connection.ExecuteAsync(@"
                    INSERT INTO inventario_movimientos (item_id, tipo_mov_id, cantidad, motivo, fecha_hora)
                    VALUES (@ItemId, @TipoMovId, 1, 'Alta de vehículo', CURRENT_TIMESTAMP);",
                    new { ItemId = itemId.Value, TipoMovId = tipoEntrada.Value }, transaction);
            }
        }
    }

    private static async Task RecalcularEstadoOperativoAsync(
        DbConnection connection, DbTransaction transaction, int vehiculoId)
    {
        var enProceso = await connection.ExecuteScalarAsync<bool>(@"
            SELECT EXISTS(
                SELECT 1 FROM vehiculo_mantenimientos
                WHERE vehiculo_id = @Id AND estado = 'En proceso'
                  AND eliminado_en IS NULL)",
            new { Id = vehiculoId }, transaction);

        if (enProceso)
        {
            await connection.ExecuteAsync(@"
                UPDATE vehiculos SET estado_operativo = 'Mantenimiento', updated_at = CURRENT_TIMESTAMP
                WHERE vehiculo_id = @Id", new { Id = vehiculoId }, transaction);
        }
        else
        {
            await connection.ExecuteAsync(@"
                UPDATE vehiculos SET estado_operativo = 'Operativa', updated_at = CURRENT_TIMESTAMP
                WHERE vehiculo_id = @Id AND estado_operativo = 'Mantenimiento'",
                new { Id = vehiculoId }, transaction);
        }
    }

    // Sincroniza el odómetro del vehículo cuando el kilometraje registrado en un
    // mantenimiento supera el acumulado actual. Las emergencias posteriores
    // seguirán sumando desde este nuevo valor.
    private static async Task SincronizarOdometroAsync(
        DbConnection connection, DbTransaction transaction, int vehiculoId, int? kilometraje)
    {
        if (!kilometraje.HasValue) return;

        await connection.ExecuteAsync(@"
            UPDATE vehiculos
            SET kilometraje = @Km, updated_at = CURRENT_TIMESTAMP
            WHERE vehiculo_id = @Id AND kilometraje < @Km",
            new { Id = vehiculoId, Km = kilometraje.Value }, transaction);
    }

    // ── Utilidades ───────────────────────────────────────────────────────────
    private static DynamicParameters Parametros(VehiculoCreateDto dto)
    {
        var parameters = new DynamicParameters();
        parameters.Add("Codigo", string.IsNullOrWhiteSpace(dto.Codigo) ? null : dto.Codigo.Trim());
        parameters.Add("TipoId", dto.TipoId);
        parameters.Add("Marca", dto.Marca.Trim());
        parameters.Add("Modelo", dto.Modelo.Trim());
        parameters.Add("Anio", dto.Anio);
        parameters.Add("Color", string.IsNullOrWhiteSpace(dto.Color) ? null : dto.Color.Trim());
        parameters.Add("Placa", string.IsNullOrWhiteSpace(dto.Placa) ? null : dto.Placa.Trim());
        parameters.Add("Chasis", string.IsNullOrWhiteSpace(dto.Chasis) ? null : dto.Chasis.Trim());
        parameters.Add("Motor", string.IsNullOrWhiteSpace(dto.Motor) ? null : dto.Motor.Trim());
        parameters.Add("NoUnidad", string.IsNullOrWhiteSpace(dto.NoUnidad) ? null : dto.NoUnidad.Trim());
        parameters.Add("Combustible", string.IsNullOrWhiteSpace(dto.Combustible) ? null : dto.Combustible.Trim());
        parameters.Add("CapacidadTanque", dto.CapacidadTanque);
        parameters.Add("Kilometraje", dto.Kilometraje < 0 ? 0 : dto.Kilometraje);
        parameters.Add("CondicionLlantas", string.IsNullOrWhiteSpace(dto.CondicionLlantas) ? null : dto.CondicionLlantas.Trim());
        parameters.Add("VolanteDireccion", string.IsNullOrWhiteSpace(dto.VolanteDireccion) ? null : dto.VolanteDireccion.Trim());
        parameters.Add("SeguroHasta", dto.SeguroHasta?.Date);
        parameters.Add("EstadoOperativo", string.IsNullOrWhiteSpace(dto.EstadoOperativo) ? "Operativa" : Normalizar(dto.EstadoOperativo));
        parameters.Add("Origen", string.IsNullOrWhiteSpace(dto.Origen) ? "Compra Propia" : Normalizar(dto.Origen));
        parameters.Add("Estado", string.IsNullOrWhiteSpace(dto.Estado) ? "Activo" : Normalizar(dto.Estado));
        parameters.Add("ValorUnitario", dto.ValorUnitario < 0 ? 0 : dto.ValorUnitario);
        parameters.Add("Ubicacion", string.IsNullOrWhiteSpace(dto.Ubicacion) ? null : dto.Ubicacion.Trim());
        return parameters;
    }

    private static string? Validar(VehiculoCreateDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Marca)) return "La marca es obligatoria.";
        if (string.IsNullOrWhiteSpace(dto.Modelo)) return "El modelo es obligatorio.";
        if (dto.ValorUnitario < 0) return "El valor del vehículo no puede ser negativo.";
        if (dto.Kilometraje < 0) return "El kilometraje no puede ser negativo.";
        if (!string.IsNullOrWhiteSpace(dto.EstadoOperativo) && !EstadosOperativos.Contains(dto.EstadoOperativo))
            return "El estado operativo no es válido.";
        if (!string.IsNullOrWhiteSpace(dto.Origen) && !Origenes.Contains(dto.Origen))
            return "El origen debe ser 'Compra Propia' o 'Donado'.";
        if (!string.IsNullOrWhiteSpace(dto.Estado) && !EstadosRegistro.Contains(dto.Estado))
            return "El estado debe ser 'Activo' o 'Inactivo'.";
        return null;
    }

    private sealed class UnidadEtiqueta
    {
        public string? Tipo { get; set; }
        public string? NoUnidad { get; set; }
        public string? Codigo { get; set; }
        public string? Placa { get; set; }
        public string? Marca { get; set; }
        public string? Modelo { get; set; }
    }

    private sealed class AsignacionRow
    {
        public int AsignacionId { get; set; }
        public int VehiculoId { get; set; }
        public Guid PilotoUsuarioId { get; set; }
        public string TipoServicio { get; set; } = "";
        public DateTime FechaProgramada { get; set; }
        public bool Aceptada { get; set; }
        public int? MantenimientoId { get; set; }
    }

    private static string ConstruirEtiquetaUnidad(
        string? tipo, string? noUnidad, string? codigo, string? placa,
        string? marca, string? modelo, int vehiculoId)
    {
        var tipoTexto = string.IsNullOrWhiteSpace(tipo) ? "Unidad" : tipo.Trim();
        var numero = !string.IsNullOrWhiteSpace(noUnidad)
            ? $"Unidad {noUnidad.Trim()}"
            : !string.IsNullOrWhiteSpace(codigo)
                ? $"Código {codigo.Trim()}"
                : !string.IsNullOrWhiteSpace(placa)
                    ? $"Placa {placa.Trim()}"
                    : $"{marca} {modelo}".Trim();
        if (string.IsNullOrWhiteSpace(numero)) numero = $"#{vehiculoId}";
        return $"{tipoTexto} — {numero}";
    }

    private static void CompletarEtiquetaUnidad(AsignacionMantenimientoDto dto)
        => dto.Unidad = ConstruirEtiquetaUnidad(
            dto.TipoUnidad, dto.NoUnidad, dto.Codigo, dto.Placa, dto.Marca, dto.Modelo, dto.VehiculoId);

    private static async Task<string> ObtenerTipoYNumeroUnidadAsync(
        DbConnection connection, DbTransaction transaction, int vehiculoId)
    {
        var v = await connection.QueryFirstOrDefaultAsync<UnidadEtiqueta>(@"
            SELECT t.nombre AS Tipo, v.no_unidad AS NoUnidad, v.codigo AS Codigo,
                   v.placa AS Placa, v.marca AS Marca, v.modelo AS Modelo
            FROM vehiculos v
            LEFT JOIN cat_tipos_vehiculo t ON t.tipo_vehiculo_id = v.tipo_id
            WHERE v.vehiculo_id = @Id",
            new { Id = vehiculoId }, transaction);

        return ConstruirEtiquetaUnidad(
            v?.Tipo, v?.NoUnidad, v?.Codigo, v?.Placa, v?.Marca, v?.Modelo, vehiculoId);
    }

    private static async Task<string> ObtenerNombreUsuarioAsync(
        DbConnection connection, DbTransaction transaction, Guid usuarioId)
    {
        var nombre = await connection.QueryFirstOrDefaultAsync<string>(@"
            SELECT COALESCE(
                NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre,
                                          p.primer_apellido, p.segundo_apellido)), ''),
                u.username)
            FROM usuarios u
            LEFT JOIN personal p ON p.personal_id = u.personal_id
            WHERE u.usuario_id = @Id",
            new { Id = usuarioId }, transaction);

        return string.IsNullOrWhiteSpace(nombre) ? "El usuario" : nombre!.Trim();
    }

    // Vincula automáticamente la hoja de mantenimiento recién creada con la
    // asignación abierta del mismo vehículo, piloto/usuario y fecha vigente.
    private static async Task VincularAsignacionAsync(
        DbConnection connection, DbTransaction transaction, int vehiculoId,
        DateTime fechaIngreso, int mantenimientoId, Guid usuarioId,
        string? motivoTardanza = null, int? diasAtraso = null)
    {
        if (usuarioId == Guid.Empty) return;

        await connection.ExecuteAsync(@"
            UPDATE asignaciones_mantenimiento
            SET mantenimiento_id = @MantenimientoId,
                completada_en = CURRENT_TIMESTAMP,
                observaciones = CASE
                    WHEN @MotivoTardanza IS NULL OR btrim(@MotivoTardanza) = '' THEN observaciones
                    ELSE COALESCE(observaciones || E'\n', '') || 'Atraso (' || COALESCE(@DiasAtraso, 0) || ' día(s)): ' || @MotivoTardanza
                END
            WHERE asignacion_id = (
                SELECT asignacion_id
                FROM asignaciones_mantenimiento
                WHERE vehiculo_id = @VehiculoId
                  AND mantenimiento_id IS NULL
                  AND piloto_usuario_id = @UsuarioId
                  AND (fecha_programada = @FechaIngreso::date OR fecha_programada >= CURRENT_DATE)
                ORDER BY fecha_programada ASC, asignacion_id ASC
                LIMIT 1
            )",
            new
            {
                MantenimientoId = mantenimientoId,
                VehiculoId = vehiculoId,
                UsuarioId = usuarioId,
                FechaIngreso = fechaIngreso.Date,
                MotivoTardanza = motivoTardanza,
                DiasAtraso = diasAtraso
            }, transaction);
    }

    private static string? ValidarMantenimiento(VehiculoMantenimientoCreateDto dto)
    {
        if (dto.FechaIngreso == default) return "La fecha de ingreso es obligatoria.";
        if (string.IsNullOrWhiteSpace(dto.Tipo)) return "El tipo de mantenimiento es obligatorio.";

        var esRapido = string.Equals(dto.Tipo.Trim(), "Mantenimiento rápido", StringComparison.OrdinalIgnoreCase);

        if (!esRapido && string.IsNullOrWhiteSpace(dto.TipoAceite)) return "El tipo de aceite es obligatorio.";
        if (!dto.Kilometraje.HasValue) return "El kilometraje actual es obligatorio.";
        if (!esRapido && !dto.KilometrajeProximoServicio.HasValue) return "El kilometraje próximo de servicio es obligatorio.";
        if (!EstadosMantenimiento.Contains(dto.Estado)) return "El estado del mantenimiento no es válido.";
        if (dto.Costo < 0) return "El costo no puede ser negativo.";
        return null;
    }

    private static string ConstruirNombre(string? tipo, VehiculoCreateDto dto)
    {
        var tipoNormalizado = tipo?.Trim();
        var tipoYaEsVehiculo = !string.IsNullOrWhiteSpace(tipoNormalizado)
            && tipoNormalizado.StartsWith("Vehículo", StringComparison.OrdinalIgnoreCase);

        var partes = new List<string>();
        if (!tipoYaEsVehiculo) partes.Add("Vehículo");
        if (!string.IsNullOrWhiteSpace(tipoNormalizado)) partes.Add(tipoNormalizado);
        partes.Add(dto.Marca.Trim());
        partes.Add(dto.Modelo.Trim());
        if (dto.Anio.HasValue) partes.Add(dto.Anio.Value.ToString());
        if (!string.IsNullOrWhiteSpace(dto.Chasis)) partes.Add($"chasis {dto.Chasis.Trim()}");

        var nombre = string.Join(' ', partes);
        return nombre.Length > 200 ? nombre[..200] : nombre;
    }

    private static string? Limpiar(string? valor)
        => string.IsNullOrWhiteSpace(valor) ? null : valor.Trim();

    private static string Normalizar(string valor)
    {
        var limpio = valor.Trim().ToLowerInvariant();
        return limpio switch
        {
            "compra propia" => "Compra Propia",
            "donado" => "Donado",
            "activo" => "Activo",
            "inactivo" => "Inactivo",
            "operativa" => "Operativa",
            "en servicio" => "En Servicio",
            "mantenimiento" => "Mantenimiento",
            "fuera de servicio" => "Fuera de Servicio",
            "preventivo" => "Preventivo",
            "correctivo" => "Correctivo",
            "en proceso" => "En proceso",
            "finalizado" => "Finalizado",
            _ => valor.Trim()
        };
    }

    public async Task<List<AlertaMantenimientoDto>> GetAlertasMantenimientoAsync()
    {
        using var connection = AbrirConexion();

        var umbralKm = 500;
        var diasPrevios = 7;

        var filas = await connection.QueryAsync<AlertaMantenimientoDto>(@"
            SELECT
                v.vehiculo_id,
                v.codigo,
                v.no_unidad,
                v.marca,
                v.modelo,
                v.placa,
                v.kilometraje,
                lm.kilometraje_proximo_servicio,
                lm.fecha_siguiente_mantenimiento
            FROM vehiculos v
            LEFT JOIN LATERAL (
                SELECT m.kilometraje_proximo_servicio, m.fecha_siguiente_mantenimiento
                FROM vehiculo_mantenimientos m
                WHERE m.vehiculo_id = v.vehiculo_id
                ORDER BY m.fecha_ingreso DESC, m.mantenimiento_id DESC
                LIMIT 1
            ) lm ON TRUE
            WHERE v.estado = 'Activo'
              AND (
                (lm.kilometraje_proximo_servicio IS NOT NULL AND v.kilometraje >= lm.kilometraje_proximo_servicio - @UmbralKm)
                OR (lm.fecha_siguiente_mantenimiento IS NOT NULL AND lm.fecha_siguiente_mantenimiento <= CURRENT_DATE + @DiasPrevios)
              )",
            new { UmbralKm = umbralKm, DiasPrevios = diasPrevios });

        var resultado = new List<AlertaMantenimientoDto>();
        var hoy = DateTime.Today;
        foreach (var fila in filas)
        {
            var unidad = fila.NoUnidad ?? fila.Codigo ?? $"{fila.Marca} {fila.Modelo}".Trim();
            var vencida = fila.FechaSiguienteMantenimiento.HasValue && fila.FechaSiguienteMantenimiento.Value.Date < hoy;

            if (fila.FechaSiguienteMantenimiento.HasValue && fila.FechaSiguienteMantenimiento.Value.Date <= hoy.AddDays(diasPrevios))
            {
                fila.Tipo = vencida ? "fecha_vencida" : "fecha_proxima";
                fila.Mensaje = vencida
                    ? $"Unidad {unidad}: mantenimiento vencido ({fila.FechaSiguienteMantenimiento.Value:dd/MM/yyyy})."
                    : $"Unidad {unidad}: mantenimiento programado para {fila.FechaSiguienteMantenimiento.Value:dd/MM/yyyy}.";
                resultado.Add(fila);
            }
            else if (fila.KilometrajeProximoServicio.HasValue)
            {
                fila.Tipo = "km";
                fila.Mensaje = $"Unidad {unidad}: {fila.Kilometraje:N0} km, próximo servicio a {fila.KilometrajeProximoServicio:N0} km.";
                resultado.Add(fila);
            }
        }

        return resultado;
    }
}
