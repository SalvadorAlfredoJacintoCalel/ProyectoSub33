using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Dapper;
using Npgsql;
using Backend_Sub33.Data;
using Backend_Sub33.DTOs;
using Backend_Sub33.DTOs.Inventario;
using Backend_Sub33.Exceptions;
using Backend_Sub33.Helpers;

namespace Backend_Sub33.Services
{
    public sealed class AsignacionEmergenciaCreateDto
    {
        public int VehiculoId { get; set; }
        public Guid PilotoPersonalId { get; set; }
        public Guid CamilleroPersonalId { get; set; }
        public string TipoServicio { get; set; } = string.Empty;
        public string? Descripcion { get; set; }
    }

    public sealed class AsignacionEmergenciaDto
    {
        public int Id { get; set; }
        public int VehiculoId { get; set; }
        public string Unidad { get; set; } = string.Empty;
        public Guid PilotoUsuarioId { get; set; }
        public Guid? PilotoPersonalId { get; set; }
        public string? PilotoNombre { get; set; }
        public int? PilotoRolServicioId { get; set; }
        public Guid CamilleroUsuarioId { get; set; }
        public Guid? CamilleroPersonalId { get; set; }
        public string? CamilleroNombre { get; set; }
        public int? CamilleroRolServicioId { get; set; }
        public string TipoServicio { get; set; } = string.Empty;
        public string? Descripcion { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime? FechaProgramada { get; set; }
        public DateTime? CompletadaEn { get; set; }
        public DateTime? ReactivadaEn { get; set; }
    }

    public interface IEmergenciaService
    {
        Task<EmergenciaListResponseDto> ListarEmergenciasAsync(EmergenciaFiltrosDto filtros);
        Task<EmergenciaResponseDto?> ObtenerEmergenciaPorIdAsync(int id);
        Task<EmergenciaResponseDto> CrearEmergenciaAsync(EmergenciaCreateDto dto);
        Task<EmergenciaResponseDto?> ActualizarEmergenciaAsync(int id, EmergenciaUpdateDto dto);
        Task<bool> CambiarEstadoAsync(int id, string estado);
        Task<string> ObtenerSiguienteIncidenteAsync();
        Task<AsignacionEmergenciaDto> CrearAsignacionAsync(AsignacionEmergenciaCreateDto dto, Guid adminId);
        Task<List<AsignacionEmergenciaDto>> ListarAsignacionesAsync();
        Task<List<AsignacionEmergenciaDto>> ListarMisAsignacionesAsync(Guid usuarioId);
        Task ReenviarAsignacionAsync(int id);
    }

    public class EmergenciaService : IEmergenciaService
    {
        private readonly AppDbContext _context;
        private readonly ICurrentUser _currentUser;

        public EmergenciaService(AppDbContext context, ICurrentUser currentUser)
        {
            _context = context;
            _currentUser = currentUser;
        }

        private System.Data.Common.DbConnection AbrirConexion()
        {
            var connectionString = _context.Database.GetConnectionString()
                ?? throw new InvalidOperationException("No se encontró la cadena de conexión de la base de datos.");
            var connection = new NpgsqlConnection(connectionString);
            connection.Open();
            return connection;
        }

        private sealed class RolServicioRow
        {
            public int RolServicioId { get; set; }
            public string Nombre { get; set; } = string.Empty;
        }

        private sealed class VehiculoEmergenciaRow
        {
            public int VehiculoId { get; set; }
            public string? Codigo { get; set; }
            public string? NoUnidad { get; set; }
            public string? Marca { get; set; }
            public string? Modelo { get; set; }
            public string Estado { get; set; } = string.Empty;
            public string EstadoOperativo { get; set; } = string.Empty;
        }

        private sealed class EmergenciaEstadoRow
        {
            public int ServicioId { get; set; }
            public string Estado { get; set; } = string.Empty;
            public int? VehiculoId { get; set; }
            public int? KilometrajeRecorrido { get; set; }
            public Guid? FormuladoPorId { get; set; }
        }

        private sealed class AsignacionUsuarioRow
        {
            public Guid UsuarioId { get; set; }
            public Guid? PersonalId { get; set; }
            public string? Nombre { get; set; }
            public int? RolServicioId { get; set; }
        }

        private sealed class AsignacionEmergenciaRow
        {
            public int Id { get; set; }
            public int VehiculoId { get; set; }
            public string Unidad { get; set; } = string.Empty;
            public Guid PilotoUsuarioId { get; set; }
            public Guid? PilotoPersonalId { get; set; }
            public string? PilotoNombre { get; set; }
            public int? PilotoRolServicioId { get; set; }
            public Guid CamilleroUsuarioId { get; set; }
            public Guid? CamilleroPersonalId { get; set; }
            public string? CamilleroNombre { get; set; }
            public int? CamilleroRolServicioId { get; set; }
            public string TipoServicio { get; set; } = string.Empty;
            public string? Descripcion { get; set; }
            public DateTime CreatedAt { get; set; }
            public DateTime? FechaProgramada { get; set; }
            public DateTime? CompletadaEn { get; set; }
            public DateTime? ReactivadaEn { get; set; }
        }

        private static AsignacionEmergenciaDto ToAsignacionDto(AsignacionEmergenciaRow row) => new()
        {
            Id = row.Id,
            VehiculoId = row.VehiculoId,
            Unidad = row.Unidad,
            PilotoUsuarioId = row.PilotoUsuarioId,
            PilotoPersonalId = row.PilotoPersonalId,
            PilotoNombre = row.PilotoNombre,
            PilotoRolServicioId = row.PilotoRolServicioId,
            CamilleroUsuarioId = row.CamilleroUsuarioId,
            CamilleroPersonalId = row.CamilleroPersonalId,
            CamilleroNombre = row.CamilleroNombre,
            CamilleroRolServicioId = row.CamilleroRolServicioId,
            TipoServicio = row.TipoServicio,
            Descripcion = row.Descripcion,
            CreatedAt = row.CreatedAt,
            FechaProgramada = row.FechaProgramada,
            CompletadaEn = row.CompletadaEn,
            ReactivadaEn = row.ReactivadaEn,
        };

        private static string ResolverNombreVehiculo(VehiculoEmergenciaRow vehiculo)
        {
            if (!string.IsNullOrWhiteSpace(vehiculo.NoUnidad)) return vehiculo.NoUnidad.Trim();
            if (!string.IsNullOrWhiteSpace(vehiculo.Codigo)) return vehiculo.Codigo.Trim();
            return $"{vehiculo.Marca} {vehiculo.Modelo}".Trim();
        }

        private static async Task<VehiculoEmergenciaRow> ObtenerVehiculoAsync(
            System.Data.Common.DbConnection connection,
            int vehiculoId,
            System.Data.Common.DbTransaction? transaction)
        {
            var vehiculo = await connection.QueryFirstOrDefaultAsync<VehiculoEmergenciaRow>(
                @"SELECT vehiculo_id, codigo, no_unidad, marca, modelo, estado, estado_operativo
                  FROM vehiculos
                  WHERE vehiculo_id = @Id",
                new { Id = vehiculoId }, transaction);

            if (vehiculo == null)
            {
                throw new ReglaNegocioException(
                    "VEHICULO_NO_EXISTE",
                    "El vehículo seleccionado ya no existe. Actualiza la lista y elige otro.");
            }

            return vehiculo;
        }

        private static async Task<VehiculoEmergenciaRow> ValidarVehiculoDisponibleAsync(
            System.Data.Common.DbConnection connection,
            int? vehiculoId,
            System.Data.Common.DbTransaction? transaction,
            int? servicioExcluir = null)
        {
            if (!vehiculoId.HasValue)
            {
                throw new ReglaNegocioException(
                    "VEHICULO_OBLIGATORIO",
                    "Selecciona el vehículo que atendió la emergencia.");
            }

            var vehiculo = await ObtenerVehiculoAsync(connection, vehiculoId.Value, transaction);
            var nombreVehiculo = ResolverNombreVehiculo(vehiculo);

            if (vehiculo.Estado != "Activo" || vehiculo.EstadoOperativo != "Operativa")
            {
                throw new ReglaNegocioException(
                    "VEHICULO_NO_DISPONIBLE",
                    $"El vehículo {nombreVehiculo} no está disponible (estado: {vehiculo.EstadoOperativo}). " +
                    "Cambia el vehículo o actualiza su estado en el módulo de Vehículos.");
            }

            var sqlDuplicado = servicioExcluir.HasValue
                ? "SELECT COUNT(*) FROM emergencias_servicios WHERE vehiculo_id = @VehiculoId AND estado = 'En proceso' AND servicio_id <> @ServicioId"
                : "SELECT COUNT(*) FROM emergencias_servicios WHERE vehiculo_id = @VehiculoId AND estado = 'En proceso'";

            var duplicado = await connection.ExecuteScalarAsync<int>(
                sqlDuplicado,
                new { VehiculoId = vehiculoId.Value, ServicioId = servicioExcluir ?? 0 },
                transaction);

            if (duplicado > 0)
            {
                var sqlConflicto = servicioExcluir.HasValue
                    ? "SELECT numero_incidente FROM emergencias_servicios WHERE vehiculo_id = @VehiculoId AND estado = 'En proceso' AND servicio_id <> @ServicioId ORDER BY servicio_id DESC LIMIT 1"
                    : "SELECT numero_incidente FROM emergencias_servicios WHERE vehiculo_id = @VehiculoId AND estado = 'En proceso' ORDER BY servicio_id DESC LIMIT 1";

                var incidente = await connection.QueryFirstOrDefaultAsync<string?>(
                    sqlConflicto,
                    new { VehiculoId = vehiculoId.Value, ServicioId = servicioExcluir ?? 0 },
                    transaction);

                var referencia = string.IsNullOrWhiteSpace(incidente)
                    ? "otra emergencia en proceso"
                    : $"la emergencia {incidente}";

                throw new ReglaNegocioException(
                    "VEHICULO_EN_USO",
                    $"El vehículo {nombreVehiculo} está asignado a {referencia}. " +
                    "Finaliza esa emergencia o selecciona otro vehículo.");
            }

            return vehiculo;
        }

        private static async Task AsignarVehiculoEnServicioAsync(
            System.Data.Common.DbConnection connection,
            System.Data.Common.DbTransaction transaction,
            int vehiculoId)
        {
            await connection.ExecuteAsync(
                @"UPDATE vehiculos
                  SET estado_operativo = 'En Servicio', updated_at = CURRENT_TIMESTAMP
                  WHERE vehiculo_id = @Id AND estado = 'Activo'",
                new { Id = vehiculoId }, transaction);
        }

        private static async Task LiberarVehiculoAsync(
            System.Data.Common.DbConnection connection,
            System.Data.Common.DbTransaction transaction,
            int vehiculoId)
        {
            await connection.ExecuteAsync(
                @"UPDATE vehiculos
                  SET estado_operativo = 'Operativa', updated_at = CURRENT_TIMESTAMP
                  WHERE vehiculo_id = @Id AND estado_operativo = 'En Servicio'",
                new { Id = vehiculoId }, transaction);
        }

        private static async Task MarcarAsignacionCompletadaAsync(
            System.Data.Common.DbConnection connection,
            System.Data.Common.DbTransaction transaction,
            int vehiculoId,
            DateTime? fechaServicio,
            int? asignacionId,
            List<PersonalAsignadoDto>? personalAsignado)
        {
            var ahora = GuatemalaTime.Now;

            if (asignacionId.HasValue)
            {
                await connection.ExecuteAsync(
                    @"UPDATE asignaciones_emergencias
                         SET fecha_realizacion = @Ahora
                       WHERE id = @Id AND fecha_realizacion IS NULL",
                    new { Ahora = ahora, Id = asignacionId.Value }, transaction);
                return;
            }

            var fecha = fechaServicio ?? GuatemalaTime.Today;
            var personalIds = (personalAsignado ?? new List<PersonalAsignadoDto>())
                .Where(p => p.PersonalId.HasValue)
                .Select(p => p.PersonalId!.Value)
                .ToArray();

            var sql = @"UPDATE asignaciones_emergencias a
                         SET fecha_realizacion = @Ahora
                       WHERE a.fecha_realizacion IS NULL
                         AND a.vehiculo_id = @VehiculoId
                         AND (
                               COALESCE(a.fecha_programada, a.created_at::date) = @Fecha::date";
            if (personalIds.Length > 0)
            {
                sql += @"
                               OR a.piloto_usuario_id IN (SELECT u.usuario_id FROM usuarios u WHERE u.personal_id = ANY(@PersonalIds))
                               OR a.camillero_usuario_id IN (SELECT u.usuario_id FROM usuarios u WHERE u.personal_id = ANY(@PersonalIds))";
            }
            sql += ")";

            await connection.ExecuteAsync(
                sql,
                new
                {
                    Ahora = ahora,
                    VehiculoId = vehiculoId,
                    Fecha = fecha,
                    PersonalIds = personalIds,
                }, transaction);
        }

        private static async Task AjustarKilometrajeAsync(
            System.Data.Common.DbConnection connection,
            System.Data.Common.DbTransaction transaction,
            int vehiculoId,
            int delta)
        {
            if (delta == 0) return;
            await connection.ExecuteAsync(
                @"UPDATE vehiculos
                  SET kilometraje = GREATEST(0, kilometraje + @Delta), updated_at = CURRENT_TIMESTAMP
                  WHERE vehiculo_id = @Id",
                new { Id = vehiculoId, Delta = delta }, transaction);
        }

        private static string NormalizarRol(string? s)
        {
            if (string.IsNullOrWhiteSpace(s)) return string.Empty;
            var descompuesto = s.Trim().ToLowerInvariant().Normalize(System.Text.NormalizationForm.FormD);
            var sb = new System.Text.StringBuilder(descompuesto.Length);
            foreach (var c in descompuesto)
            {
                if (System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.NonSpacingMark)
                {
                    sb.Append(c);
                }
            }
            return sb.ToString().Normalize(System.Text.NormalizationForm.FormC);
        }

        // Regla operativa: mínimo 2 personas, al menos 1 Piloto y 1 acompañante
        // (Camillero o Socorrista). Solo se exige un rol si ese rol existe en el catálogo.
        private static async Task ValidarPersonalAsignadoAsync(System.Data.Common.DbConnection connection, IEnumerable<PersonalAsignadoDto>? personal)
        {
            var lista = (personal ?? Enumerable.Empty<PersonalAsignadoDto>()).ToList();

            var roles = (await connection.QueryAsync<RolServicioRow>(
                "SELECT rol_servicio_id AS RolServicioId, nombre AS Nombre FROM cat_roles_servicio")).ToList();

            int? RolId(string esperado) => roles
                .Where(r => NormalizarRol(r.Nombre) == esperado)
                .Select(r => (int?)r.RolServicioId)
                .FirstOrDefault();

            var idPiloto = RolId("piloto");
            var idCamillero = RolId("camillero");
            var idSocorrista = RolId("socorrista");

            if (lista.Count == 0)
            {
                throw new ReglaNegocioException(
                    "PERSONAL_VACIO",
                    "Asigna al menos una persona que haya atendido la emergencia.");
            }

            if (lista.Any(p => p.RolServicioId == null))
            {
                throw new ReglaNegocioException(
                    "PERSONAL_SIN_ROL",
                    "Hay una persona asignada sin rol. Asigna Piloto, Camillero o Socorrista a cada una.");
            }

            if (lista.Count < 2)
            {
                throw new ReglaNegocioException(
                    "PERSONAL_INSUFICIENTE",
                    "Debes asignar al menos 2 personas a la emergencia.");
            }

            var rolesSel = lista.Select(p => p.RolServicioId).ToList();

            if (idPiloto != null && !rolesSel.Contains(idPiloto.Value))
            {
                throw new ReglaNegocioException(
                    "PERSONAL_SIN_PILOTO",
                    "El personal asignado debe incluir al menos un Piloto. Agrega uno y vuelve a guardar.");
            }

            var tieneAcompanante =
                (idCamillero != null && rolesSel.Contains(idCamillero.Value)) ||
                (idSocorrista != null && rolesSel.Contains(idSocorrista.Value));

            if ((idCamillero != null || idSocorrista != null) && !tieneAcompanante)
            {
                throw new ReglaNegocioException(
                    "PERSONAL_SIN_ACOMPANANTE",
                    "El personal asignado debe incluir un acompañante (Camillero o Socorrista).");
            }
        }

        private void ValidarPropiedadEmergencia(EmergenciaEstadoRow actual)
        {
            if (_currentUser.EsAdmin) return;

            var personalId = _currentUser.PersonalId;

            if (!personalId.HasValue)
            {
                throw new UnauthorizedAccessException("Solo el creador o un administrador pueden modificar esta emergencia.");
            }

            if (!actual.FormuladoPorId.HasValue || actual.FormuladoPorId.Value != personalId.Value)
            {
                throw new UnauthorizedAccessException("Solo el creador o un administrador pueden modificar esta emergencia.");
            }
        }

        public async Task<EmergenciaListResponseDto> ListarEmergenciasAsync(EmergenciaFiltrosDto filtros)
        {
            using var connection = AbrirConexion();

            var whereConditions = new List<string> { "1=1" };
            var parameters = new DynamicParameters();

            if (!string.IsNullOrWhiteSpace(filtros.Busqueda))
            {
                whereConditions.Add(@"(es.numero_incidente ILIKE @Busqueda OR es.paciente ILIKE @Busqueda OR es.solicitante ILIKE @Busqueda OR es.domicilio ILIKE @Busqueda OR es.ubicacion ILIKE @Busqueda)");
                parameters.Add("Busqueda", $"%{filtros.Busqueda}%");
            }

            if (!string.IsNullOrWhiteSpace(filtros.Unidad))
            {
                whereConditions.Add("es.unidad_asignada_nombre ILIKE @Unidad");
                parameters.Add("Unidad", $"%{filtros.Unidad}%");
            }

            if (!string.IsNullOrWhiteSpace(filtros.Tipo))
            {
                whereConditions.Add("EXISTS (SELECT 1 FROM servicio_tipos_asistencia sta WHERE sta.servicio_id = es.servicio_id AND sta.tipo_asistencia = @Tipo)");
                parameters.Add("Tipo", filtros.Tipo);
            }

            if (!string.IsNullOrWhiteSpace(filtros.Piloto))
            {
                whereConditions.Add("EXISTS (SELECT 1 FROM servicio_personal_asignado spa WHERE spa.servicio_id = es.servicio_id AND spa.nombre_personal ILIKE @Piloto)");
                parameters.Add("Piloto", $"%{filtros.Piloto}%");
            }

            if (filtros.FormuladoPorId.HasValue)
            {
                whereConditions.Add("es.formulado_por_id = @FormuladoPorId");
                parameters.Add("FormuladoPorId", filtros.FormuladoPorId.Value);
            }

            if (filtros.Desde.HasValue)
            {
                whereConditions.Add("es.fecha >= @Desde");
                parameters.Add("Desde", filtros.Desde.Value);
            }

            if (filtros.Hasta.HasValue)
            {
                whereConditions.Add("es.fecha <= @Hasta");
                parameters.Add("Hasta", filtros.Hasta.Value);
            }

            if (!string.IsNullOrWhiteSpace(filtros.Estado))
            {
                whereConditions.Add("es.estado = @Estado");
                parameters.Add("Estado", filtros.Estado);
            }
            else
            {
                whereConditions.Add("es.estado <> 'Inactivo'");
            }

            var whereClause = string.Join(" AND ", whereConditions);

            var sqlTotal = $"SELECT COUNT(*) FROM emergencias_servicios es WHERE {whereClause}";
            var totalItems = await connection.ExecuteScalarAsync<int>(sqlTotal, parameters);

            var offset = (filtros.Pagina - 1) * filtros.TamanoPagina;
            var sql = $@"
                SELECT 
                    es.servicio_id,
                    es.numero_incidente,
                    es.fecha,
                    to_char(es.hora_salida, 'HH24:MI') AS hora_salida,
                    to_char(es.hora_entrada, 'HH24:MI') AS hora_entrada,
                    es.solicitud_tipo,
                    es.paciente,
                    es.edad,
                    es.genero,
                    es.ubicacion,
                    es.tipo_emergencia_id,
                    es.hospital_destino_nombre,
                    es.unidad_asignada_nombre,
                    es.vehiculo_id,
                    es.kilometraje_recorrido,
                    es.estado,
                    es.formulado_por_id,
                    COALESCE(
                        (SELECT string_agg(sta.tipo_asistencia, ', ') 
                         FROM servicio_tipos_asistencia sta 
                         WHERE sta.servicio_id = es.servicio_id),
                        ''
                    ) AS tipos_asistencia_raw,
                    COALESCE(
                        NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido)), ''),
                        es.creado_por_nombre
                    ) AS creado_por_nombre,
                    COALESCE(
                        (SELECT string_agg(TRIM(spa.nombre_personal) || ' (' || COALESCE(crs.nombre, 'Asignado') || ')', ', ')
                         FROM servicio_personal_asignado spa
                         LEFT JOIN cat_roles_servicio crs ON crs.rol_servicio_id = spa.rol_servicio_id
                         WHERE spa.servicio_id = es.servicio_id),
                        ''
                    ) AS personal_asignado_resumen
                FROM emergencias_servicios es
                LEFT JOIN personal p ON p.personal_id = es.formulado_por_id
                WHERE {whereClause}
                ORDER BY es.fecha DESC, es.servicio_id DESC
                LIMIT @TamanoPagina OFFSET @Offset";

            parameters.Add("TamanoPagina", filtros.TamanoPagina);
            parameters.Add("Offset", offset);

            var items = await connection.QueryAsync<EmergenciaListItemDto>(sql, parameters);

            var listaItems = items.ToList();
            foreach (var item in listaItems)
            {
                if (!string.IsNullOrEmpty(item.TiposAsistenciaRaw))
                {
                    item.TiposAsistencia = item.TiposAsistenciaRaw.Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries).Select(t => t.Trim()).ToList();
                }
            }

            var totalPaginas = (int)Math.Ceiling((double)totalItems / filtros.TamanoPagina);

            return new EmergenciaListResponseDto
            {
                Items = listaItems,
                TotalItems = totalItems,
                PaginaActual = filtros.Pagina,
                TamanoPagina = filtros.TamanoPagina,
                TotalPaginas = totalPaginas,
                TienePaginaAnterior = filtros.Pagina > 1,
                TienePaginaSiguiente = filtros.Pagina < totalPaginas
            };
        }

        public async Task<EmergenciaResponseDto?> ObtenerEmergenciaPorIdAsync(int id)
        {
            using var connection = AbrirConexion();

                var sql = @"
                SELECT 
                    e.servicio_id,
                    e.numero_incidente,
                    e.fecha,
                    to_char(e.hora_salida, 'HH24:MI') AS hora_salida,
                    to_char(e.hora_entrada, 'HH24:MI') AS hora_entrada,
                    e.solicitud_tipo,
                    e.paciente,
                    e.edad,
                    e.genero,
                    e.solicitante,
                    e.acompanante,
                    e.domicilio,
                    e.fallecio,
                    e.ubicacion,
                    e.tipo_emergencia_id,
                    e.hospital_destino_id,
                    e.hospital_destino_nombre,
                    e.estado_entrega,
                    e.unidad_asignada_id,
                    e.unidad_asignada_nombre,
                    e.vehiculo_id,
                    e.kilometraje_recorrido,
                    e.formulado_por_id,
                    COALESCE(
                        NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido)), ''),
                        e.creado_por_nombre
                    ) AS creado_por_nombre,
                    e.resumen,
                    e.estado,
                    e.created_at AS fecha_creacion,
                    e.updated_at AS fecha_modificacion
                FROM emergencias_servicios e
                LEFT JOIN personal p ON p.personal_id = e.formulado_por_id
                WHERE e.servicio_id = @Id";

            var emergencia = await connection.QueryFirstOrDefaultAsync<EmergenciaResponseDto>(sql, new { Id = id });

            if (emergencia == null) return null;

            var sqlTipos = "SELECT tipo_asistencia FROM servicio_tipos_asistencia WHERE servicio_id = @Id";
            var tipos = await connection.QueryAsync<string>(sqlTipos, new { Id = id });
            emergencia.TiposAsistencia = tipos.ToList();

            var sqlPersonal = "SELECT spa.personal_id, spa.nombre_personal, spa.rol_servicio_id, COALESCE(crs.nombre, '') AS rol_en_servicio FROM servicio_personal_asignado spa LEFT JOIN cat_roles_servicio crs ON crs.rol_servicio_id = spa.rol_servicio_id WHERE spa.servicio_id = @Id";
            var personal = await connection.QueryAsync<PersonalAsignadoDto>(sqlPersonal, new { Id = id });
            emergencia.PersonalAsignado = personal.ToList();

            var sqlSignos = "SELECT presion_arterial, frecuencia_cardiaca, frecuencia_respiratoria, saturacion_oxigeno, to_char(hora_toma, 'HH24:MI') AS hora_toma FROM signos_vitales_paciente WHERE servicio_id = @Id";
            var signos = await connection.QueryFirstOrDefaultAsync<SignosVitalesDto>(sqlSignos, new { Id = id });
            emergencia.SignosVitales = signos;

            var sqlInsumos = @"
                SELECT ei.insumo_id, ci.nombre, ei.cantidad
                  FROM emergencia_insumos ei
                  INNER JOIN cat_insumos ci ON ci.insumo_id = ei.insumo_id
                 WHERE ei.emergencia_id = @Id
                 ORDER BY ci.nombre";
            var insumos = await connection.QueryAsync<InsumoEmergenciaDetalleDto>(sqlInsumos, new { Id = id });
            emergencia.InsumosUtilizados = insumos.ToList();

            return emergencia;
        }

        public async Task<EmergenciaResponseDto> CrearEmergenciaAsync(EmergenciaCreateDto dto)
        {
            using var connection = AbrirConexion();

            await ValidarPersonalAsignadoAsync(connection, dto.PersonalAsignado);

            var vehiculo = await ValidarVehiculoDisponibleAsync(connection, dto.VehiculoId, null);
            var unidadNombre = ResolverNombreVehiculo(vehiculo);

            var tipoEmergenciaNombre = dto.TipoEmergenciaId.HasValue
                ? await connection.QueryFirstOrDefaultAsync<string?>(
                    "SELECT tipo FROM cat_tipos_emergencia WHERE tipo_emergencia_id = @Id",
                    new { Id = dto.TipoEmergenciaId.Value })
                : null;
            var esLlamadaFalsa = string.Equals(
                tipoEmergenciaNombre?.Trim(), "Llamadas falsas", StringComparison.OrdinalIgnoreCase);

            if (!esLlamadaFalsa && (!dto.KilometrajeRecorrido.HasValue || dto.KilometrajeRecorrido.Value <= 0))
            {
                throw new ReglaNegocioException(
                    "KM_OBLIGATORIO", "El kilometraje recorrido es obligatorio (mayor a 0).");
            }

            // Bloqueo de evasión de asignaciones: si el usuario tiene una asignación
            // de servicio pendiente para la fecha del formulario y registra una
            // emergencia libre (sin asignacionId), se impide el guardado para que
            // registre su servicio desde su asignación pendiente.
            if (!dto.AsignacionId.HasValue && !_currentUser.EsAdmin)
            {
                var usuarioId = _currentUser.UsuarioId;
                if (usuarioId != Guid.Empty)
                {
                    var fechaServicio = (dto.Fecha ?? GuatemalaTime.Today).Date;
                    var asignacionPendiente = await connection.QueryFirstOrDefaultAsync<string?>(
                        @"SELECT CONCAT(
                              COALESCE(NULLIF(TRIM(v.no_unidad), ''), NULLIF(TRIM(v.codigo), ''), TRIM(CONCAT_WS(' ', v.marca, v.modelo))),
                              '|', a.tipo_servicio)
                          FROM asignaciones_emergencias a
                          JOIN vehiculos v ON v.vehiculo_id = a.vehiculo_id
                          WHERE (a.piloto_usuario_id = @UsuarioId OR a.camillero_usuario_id = @UsuarioId)
                            AND a.fecha_realizacion IS NULL
                            AND COALESCE(a.fecha_programada, a.created_at::date) = @Fecha::date
                          ORDER BY a.created_at ASC
                          LIMIT 1",
                        new { UsuarioId = usuarioId, Fecha = fechaServicio });

                    if (!string.IsNullOrWhiteSpace(asignacionPendiente))
                    {
                        var partes = asignacionPendiente.Split('|');
                        var unidadPendiente = partes.Length > 0 ? partes[0] : "";
                        var tipoPendiente = partes.Length > 1 ? partes[1] : "";
                        throw new ReglaNegocioException(
                            "ASIGNACION_PENDIENTE",
                            $"Tienes una asignación pendiente para esta fecha (unidad {unidadPendiente}, servicio {tipoPendiente}). " +
                            "Registra el servicio desde tu asignación pendiente en lugar de crear una emergencia libre.");
                    }
                }
            }

            using var transaction = connection.BeginTransaction();

            int servicioId;

            try
            {
                var numeroIncidente = dto.NumeroIncidente?.Trim();
                if (string.IsNullOrEmpty(numeroIncidente))
                {
                    var anioActual = GuatemalaTime.Now.Year;
                    var ultimoCodigo = await connection.QueryFirstOrDefaultAsync<string?>(
                        "SELECT numero_incidente FROM emergencias_servicios WHERE numero_incidente LIKE @Pattern ORDER BY servicio_id DESC LIMIT 1;",
                        new { Pattern = $"INC-{anioActual}-%" }, transaction);
                    int siguienteNumero = 1;
                    if (!string.IsNullOrEmpty(ultimoCodigo))
                    {
                        var partes = ultimoCodigo.Split('-');
                        if (partes.Length == 3 && int.TryParse(partes[2], out int actual))
                        {
                            siguienteNumero = actual + 1;
                        }
                    }
                    numeroIncidente = $"INC-{anioActual}-{siguienteNumero:D3}";
                }

                var hospitalNombre = dto.HospitalDestinoNombre;
                if (string.IsNullOrWhiteSpace(hospitalNombre) && dto.HospitalDestinoId.HasValue)
                {
                    hospitalNombre = await connection.QueryFirstOrDefaultAsync<string?>(
                        "SELECT nombre FROM cat_hospitales WHERE hospital_id = @Id",
                        new { Id = dto.HospitalDestinoId.Value }, transaction);
                }

                TimeSpan? horaSalida = TimeSpan.TryParse(dto.HoraSalida, out var hs) ? hs : null;
                TimeSpan? horaEntrada = TimeSpan.TryParse(dto.HoraEntrada, out var he) ? he : null;

                var sqlEmergencia = @"
                    INSERT INTO emergencias_servicios (
                        numero_incidente, fecha, hora_salida, hora_entrada, solicitud_tipo,
                        paciente, edad, genero, solicitante, acompanante, domicilio, fallecio,
                        ubicacion, tipo_emergencia_id, hospital_destino_id, hospital_destino_nombre,
                        estado_entrega, unidad_asignada_id, unidad_asignada_nombre, vehiculo_id,
                        kilometraje_recorrido, formulado_por_id,
                        creado_por_nombre, resumen, estado
                    ) VALUES (
                        @NumeroIncidente, COALESCE(@Fecha, CURRENT_DATE), 
                        @HoraSalida, @HoraEntrada, @SolicitudTipo,
                        @Paciente, @Edad, @Genero, @Solicitante, @Acompanante, @Domicilio, @Fallecio,
                        @Ubicacion, @TipoEmergenciaId, @HospitalDestinoId, @HospitalDestinoNombre,
                        @EstadoEntrega, NULL, @UnidadAsignadaNombre, @VehiculoId,
                        @KilometrajeRecorrido, @FormuladoPorId,
                        @CreadoPorNombre, @Resumen, 'Terminado'
                    ) RETURNING servicio_id;";

                servicioId = await connection.QuerySingleAsync<int>(sqlEmergencia, new
                {
                    NumeroIncidente = numeroIncidente,
                    Fecha = dto.Fecha,
                    HoraSalida = horaSalida,
                    HoraEntrada = horaEntrada,
                    SolicitudTipo = string.IsNullOrWhiteSpace(dto.SolicitudTipo) ? "Telefónica" : dto.SolicitudTipo,
                    Paciente = dto.Paciente,
                    Edad = dto.Edad,
                    Genero = string.IsNullOrWhiteSpace(dto.Genero) ? "No especificado" : dto.Genero,
                    Solicitante = dto.Solicitante,
                    Acompanante = dto.Acompanante,
                    Domicilio = dto.Domicilio,
                    Fallecio = dto.Fallecio,
                    Ubicacion = dto.Ubicacion,
                    TipoEmergenciaId = dto.TipoEmergenciaId,
                    HospitalDestinoId = dto.HospitalDestinoId,
                    HospitalDestinoNombre = hospitalNombre,
                    EstadoEntrega = dto.EstadoEntrega,
                    UnidadAsignadaNombre = unidadNombre,
                    VehiculoId = vehiculo.VehiculoId,
                    KilometrajeRecorrido = dto.KilometrajeRecorrido,
                    FormuladoPorId = dto.FormuladoPorId,
                    CreadoPorNombre = string.IsNullOrWhiteSpace(dto.CreadoPorNombre) ? "Bombero" : dto.CreadoPorNombre,
                    Resumen = dto.Resumen
                }, transaction);

                // La emergencia se registra ya concluida: no se marca la unidad
                // como "En Servicio" para que quede disponible de inmediato. El
                // kilometraje y los insumos ya se descuentan en esta transaccion.
                var kmRecorrido = Math.Max(0, dto.KilometrajeRecorrido ?? 0);
                if (kmRecorrido > 0)
                {
                    await AjustarKilometrajeAsync(connection, transaction, vehiculo.VehiculoId, kmRecorrido);
                }

                if (dto.TiposAsistencia != null && dto.TiposAsistencia.Any())
                {
                    foreach (var tipo in dto.TiposAsistencia)
                    {
                        await connection.ExecuteAsync(
                            "INSERT INTO servicio_tipos_asistencia (servicio_id, tipo_asistencia) VALUES (@ServicioId, @Tipo)",
                            new { ServicioId = servicioId, Tipo = tipo }, transaction);
                    }
                }

                if (dto.PersonalAsignado != null && dto.PersonalAsignado.Any())
                {
                    foreach (var personal in dto.PersonalAsignado)
                    {
                        await connection.ExecuteAsync(
                            "INSERT INTO servicio_personal_asignado (servicio_id, personal_id, nombre_personal, rol_servicio_id) VALUES (@ServicioId, @PersonalId, @NombrePersonal, @RolServicioId)",
                            new { ServicioId = servicioId, PersonalId = (object?)personal.PersonalId ?? DBNull.Value, NombrePersonal = personal.NombrePersonal, RolServicioId = (object?)personal.RolServicioId ?? DBNull.Value }, transaction);
                    }
                }

                if (dto.SignosVitales != null)
                {
                    TimeSpan? horaToma = TimeSpan.TryParse(dto.SignosVitales.HoraToma, out var ht) ? ht : null;
                    await connection.ExecuteAsync(
                        @"INSERT INTO signos_vitales_paciente (servicio_id, presion_arterial, frecuencia_cardiaca, frecuencia_respiratoria, saturacion_oxigeno, hora_toma) 
                          VALUES (@ServicioId, @PresionArterial, @FrecuenciaCardiaca, @FrecuenciaRespiratoria, @SaturacionOxigeno, @HoraToma)",
                        new { ServicioId = servicioId,
                              PresionArterial = dto.SignosVitales.PresionArterial != null ? (object)dto.SignosVitales.PresionArterial : DBNull.Value,
                              FrecuenciaCardiaca = dto.SignosVitales.FrecuenciaCardiaca != null ? (object)dto.SignosVitales.FrecuenciaCardiaca : DBNull.Value,
                              FrecuenciaRespiratoria = dto.SignosVitales.FrecuenciaRespiratoria != null ? (object)dto.SignosVitales.FrecuenciaRespiratoria : DBNull.Value,
                              SaturacionOxigeno = dto.SignosVitales.SaturacionOxigeno != null ? (object)dto.SignosVitales.SaturacionOxigeno : DBNull.Value,
                              HoraToma = horaToma }, transaction);
                }

                // Procesar insumos utilizados (catálogo cat_insumos)
                if (dto.InsumosUtilizados != null && dto.InsumosUtilizados.Any())
                {
                    foreach (var ins in dto.InsumosUtilizados)
                    {
                        if (ins.InsumoId <= 0 || ins.Cantidad <= 0) continue;

                        await connection.ExecuteAsync(
                            "UPDATE cat_insumos SET cantidad_disponible = GREATEST(0, cantidad_disponible - @Cantidad) WHERE insumo_id = @InsumoId",
                            new { ins.InsumoId, ins.Cantidad }, transaction);

                        await connection.ExecuteAsync(
                            "INSERT INTO emergencia_insumos (emergencia_id, insumo_id, cantidad) VALUES (@ServicioId, @InsumoId, @Cantidad)",
                            new { ServicioId = servicioId, ins.InsumoId, ins.Cantidad }, transaction);
                    }
                }

                // Si el servicio corresponde a una asignación de traslado pendiente,
                // se marca automáticamente como realizada para reflejarlo en Inicio.
                await MarcarAsignacionCompletadaAsync(
                    connection, transaction, vehiculo.VehiculoId, dto.Fecha, dto.AsignacionId, dto.PersonalAsignado);

                transaction.Commit();
            }
            catch
            {
                transaction.Rollback();
                throw;
            }

            var creada = await ObtenerEmergenciaPorIdAsync(servicioId);
            return creada!;
        }

        public async Task<EmergenciaResponseDto?> ActualizarEmergenciaAsync(int id, EmergenciaUpdateDto dto)
        {
            using var connection = AbrirConexion();

            var actual = await connection.QueryFirstOrDefaultAsync<EmergenciaEstadoRow>(
                "SELECT servicio_id, estado, vehiculo_id, kilometraje_recorrido, formulado_por_id FROM emergencias_servicios WHERE servicio_id = @Id",
                new { Id = id });

            if (actual == null) return null;

            ValidarPropiedadEmergencia(actual);

            await ValidarPersonalAsignadoAsync(connection, dto.PersonalAsignado);

            if (!dto.VehiculoId.HasValue)
            {
                throw new ReglaNegocioException(
                    "VEHICULO_OBLIGATORIO",
                    "Selecciona el vehículo que atendió la emergencia.");
            }

            var vehiculo = actual.VehiculoId == dto.VehiculoId
                ? await ObtenerVehiculoAsync(connection, dto.VehiculoId.Value, null)
                : await ValidarVehiculoDisponibleAsync(connection, dto.VehiculoId, null, id);

            var unidadNombre = ResolverNombreVehiculo(vehiculo);

            using var transaction = connection.BeginTransaction();

            try
            {
                var hospitalNombre = dto.HospitalDestinoNombre;
                if (string.IsNullOrWhiteSpace(hospitalNombre) && dto.HospitalDestinoId.HasValue)
                {
                    hospitalNombre = await connection.QueryFirstOrDefaultAsync<string?>(
                        "SELECT nombre FROM cat_hospitales WHERE hospital_id = @Id",
                        new { Id = dto.HospitalDestinoId.Value }, transaction);
                }

                TimeSpan? horaSalida = TimeSpan.TryParse(dto.HoraSalida, out var hs) ? hs : null;
                TimeSpan? horaEntrada = TimeSpan.TryParse(dto.HoraEntrada, out var he) ? he : null;

                var sqlUpdate = @"
                    UPDATE emergencias_servicios SET
                        numero_incidente = @NumeroIncidente,
                        fecha = COALESCE(@Fecha, fecha),
                        hora_salida = @HoraSalida,
                        hora_entrada = @HoraEntrada,
                        solicitud_tipo = @SolicitudTipo,
                        paciente = @Paciente,
                        edad = @Edad,
                        genero = @Genero,
                        solicitante = @Solicitante,
                        acompanante = @Acompanante,
                        domicilio = @Domicilio,
                        fallecio = @Fallecio,
                        ubicacion = @Ubicacion,
                        tipo_emergencia_id = @TipoEmergenciaId,
                        hospital_destino_id = @HospitalDestinoId,
                        hospital_destino_nombre = @HospitalDestinoNombre,
                        estado_entrega = @EstadoEntrega,
                        unidad_asignada_id = NULL,
                        unidad_asignada_nombre = @UnidadAsignadaNombre,
                        vehiculo_id = @VehiculoId,
                        kilometraje_recorrido = @KilometrajeRecorrido,
                        formulado_por_id = @FormuladoPorId,
                        creado_por_nombre = @CreadoPorNombre,
                        resumen = @Resumen,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE servicio_id = @Id";

                await connection.ExecuteAsync(sqlUpdate, new
                {
                    Id = id,
                    NumeroIncidente = dto.NumeroIncidente,
                    Fecha = dto.Fecha,
                    HoraSalida = horaSalida,
                    HoraEntrada = horaEntrada,
                    SolicitudTipo = string.IsNullOrWhiteSpace(dto.SolicitudTipo) ? "Telefónica" : dto.SolicitudTipo,
                    Paciente = dto.Paciente,
                    Edad = dto.Edad,
                    Genero = string.IsNullOrWhiteSpace(dto.Genero) ? "No especificado" : dto.Genero,
                    Solicitante = dto.Solicitante,
                    Acompanante = dto.Acompanante,
                    Domicilio = dto.Domicilio,
                    Fallecio = dto.Fallecio,
                    Ubicacion = dto.Ubicacion,
                    TipoEmergenciaId = dto.TipoEmergenciaId,
                    HospitalDestinoId = dto.HospitalDestinoId,
                    HospitalDestinoNombre = hospitalNombre,
                    EstadoEntrega = dto.EstadoEntrega,
                    UnidadAsignadaNombre = unidadNombre,
                    VehiculoId = vehiculo.VehiculoId,
                    KilometrajeRecorrido = dto.KilometrajeRecorrido,
                    FormuladoPorId = dto.FormuladoPorId,
                    CreadoPorNombre = string.IsNullOrWhiteSpace(dto.CreadoPorNombre) ? "Bombero" : dto.CreadoPorNombre,
                    Resumen = dto.Resumen
                }, transaction);

                if (actual.VehiculoId != dto.VehiculoId)
                {
                    if (actual.VehiculoId.HasValue)
                    {
                        await LiberarVehiculoAsync(connection, transaction, actual.VehiculoId.Value);
                    }

                    if (actual.Estado == "En proceso")
                    {
                        await AsignarVehiculoEnServicioAsync(connection, transaction, vehiculo.VehiculoId);
                    }
                }

                var kmAnterior = Math.Max(0, actual.KilometrajeRecorrido ?? 0);
                var kmNuevo = Math.Max(0, dto.KilometrajeRecorrido ?? 0);
                if (actual.VehiculoId == dto.VehiculoId)
                {
                    await AjustarKilometrajeAsync(connection, transaction, vehiculo.VehiculoId, kmNuevo - kmAnterior);
                }
                else
                {
                    if (actual.VehiculoId.HasValue && kmAnterior > 0)
                    {
                        await AjustarKilometrajeAsync(connection, transaction, actual.VehiculoId.Value, -kmAnterior);
                    }
                    if (kmNuevo > 0)
                    {
                        await AjustarKilometrajeAsync(connection, transaction, vehiculo.VehiculoId, kmNuevo);
                    }
                }

                await connection.ExecuteAsync(
                    "DELETE FROM servicio_tipos_asistencia WHERE servicio_id = @Id", new { Id = id }, transaction);

                if (dto.TiposAsistencia != null && dto.TiposAsistencia.Any())
                {
                    foreach (var tipo in dto.TiposAsistencia)
                    {
                        await connection.ExecuteAsync(
                            "INSERT INTO servicio_tipos_asistencia (servicio_id, tipo_asistencia) VALUES (@ServicioId, @Tipo)",
                            new { ServicioId = id, Tipo = tipo }, transaction);
                    }
                }

                await connection.ExecuteAsync(
                    "DELETE FROM servicio_personal_asignado WHERE servicio_id = @Id", new { Id = id }, transaction);

                if (dto.PersonalAsignado != null && dto.PersonalAsignado.Any())
                {
                    foreach (var personal in dto.PersonalAsignado)
                    {
                        await connection.ExecuteAsync(
                            "INSERT INTO servicio_personal_asignado (servicio_id, personal_id, nombre_personal, rol_servicio_id) VALUES (@ServicioId, @PersonalId, @NombrePersonal, @RolServicioId)",
                            new { ServicioId = id, PersonalId = (object?)personal.PersonalId ?? DBNull.Value, NombrePersonal = personal.NombrePersonal, RolServicioId = (object?)personal.RolServicioId ?? DBNull.Value }, transaction);
                    }
                }

                if (dto.SignosVitales != null)
                {
                    TimeSpan? horaToma = TimeSpan.TryParse(dto.SignosVitales.HoraToma, out var ht) ? ht : null;

                    var existeSignos = await connection.ExecuteScalarAsync<int>(
                        "SELECT COUNT(*) FROM signos_vitales_paciente WHERE servicio_id = @Id", new { Id = id }, transaction);

                    if (existeSignos > 0)
                    {
                        await connection.ExecuteAsync(
                            @"UPDATE signos_vitales_paciente SET
                                presion_arterial = @PresionArterial,
                                frecuencia_cardiaca = @FrecuenciaCardiaca,
                                frecuencia_respiratoria = @FrecuenciaRespiratoria,
                                saturacion_oxigeno = @SaturacionOxigeno,
                                hora_toma = @HoraToma
                              WHERE servicio_id = @Id",
                            new { Id = id,
                                  PresionArterial = dto.SignosVitales.PresionArterial != null ? (object)dto.SignosVitales.PresionArterial : DBNull.Value,
                                  FrecuenciaCardiaca = dto.SignosVitales.FrecuenciaCardiaca != null ? (object)dto.SignosVitales.FrecuenciaCardiaca : DBNull.Value,
                                  FrecuenciaRespiratoria = dto.SignosVitales.FrecuenciaRespiratoria != null ? (object)dto.SignosVitales.FrecuenciaRespiratoria : DBNull.Value,
                                  SaturacionOxigeno = dto.SignosVitales.SaturacionOxigeno != null ? (object)dto.SignosVitales.SaturacionOxigeno : DBNull.Value,
                                  HoraToma = horaToma }, transaction);
                    }
                    else
                    {
                        await connection.ExecuteAsync(
                            @"INSERT INTO signos_vitales_paciente (servicio_id, presion_arterial, frecuencia_cardiaca, frecuencia_respiratoria, saturacion_oxigeno, hora_toma) 
                              VALUES (@ServicioId, @PresionArterial, @FrecuenciaCardiaca, @FrecuenciaRespiratoria, @SaturacionOxigeno, @HoraToma)",
                            new { ServicioId = id,
                                  PresionArterial = dto.SignosVitales.PresionArterial != null ? (object)dto.SignosVitales.PresionArterial : DBNull.Value,
                                  FrecuenciaCardiaca = dto.SignosVitales.FrecuenciaCardiaca != null ? (object)dto.SignosVitales.FrecuenciaCardiaca : DBNull.Value,
                                  FrecuenciaRespiratoria = dto.SignosVitales.FrecuenciaRespiratoria != null ? (object)dto.SignosVitales.FrecuenciaRespiratoria : DBNull.Value,
                                  SaturacionOxigeno = dto.SignosVitales.SaturacionOxigeno != null ? (object)dto.SignosVitales.SaturacionOxigeno : DBNull.Value,
                                  HoraToma = horaToma }, transaction);
                    }
                }

                // Reconciliar insumos utilizados (edición): revierte previos y aplica nuevos
                var insumosNuevos = (dto.InsumosUtilizados ?? new List<InsumoEmergenciaDto>())
                    .Where(i => i.InsumoId > 0 && i.Cantidad > 0)
                    .GroupBy(i => i.InsumoId)
                    .Select(g => new InsumoEmergenciaDto { InsumoId = g.Key, Cantidad = g.Sum(x => x.Cantidad) })
                    .ToList();

                var insumosPrevios = (await connection.QueryAsync<(int InsumoId, int Cantidad)>(
                    "SELECT insumo_id, cantidad FROM emergencia_insumos WHERE emergencia_id = @Id",
                    new { Id = id }, transaction)).ToDictionary(x => x.InsumoId, x => x.Cantidad);

                var insumoIds = insumosPrevios.Keys.Union(insumosNuevos.Select(i => i.InsumoId)).ToList();
                foreach (var insumoId in insumoIds)
                {
                    var cantidadPrevia = insumosPrevios.TryGetValue(insumoId, out var pv) ? pv : 0;
                    var cantidadNueva = insumosNuevos.FirstOrDefault(i => i.InsumoId == insumoId)?.Cantidad ?? 0;
                    var delta = cantidadNueva - cantidadPrevia;
                    if (delta == 0) continue;

                    if (delta > 0)
                    {
                        await connection.ExecuteAsync(
                            "UPDATE cat_insumos SET cantidad_disponible = GREATEST(0, cantidad_disponible - @Cantidad) WHERE insumo_id = @Id",
                            new { Id = insumoId, Cantidad = delta }, transaction);
                    }
                    else
                    {
                        await connection.ExecuteAsync(
                            "UPDATE cat_insumos SET cantidad_disponible = cantidad_disponible + @Cantidad WHERE insumo_id = @Id",
                            new { Id = insumoId, Cantidad = -delta }, transaction);
                    }
                }

                await connection.ExecuteAsync(
                    "DELETE FROM emergencia_insumos WHERE emergencia_id = @Id",
                    new { Id = id }, transaction);

                foreach (var ins in insumosNuevos)
                {
                    await connection.ExecuteAsync(
                        "INSERT INTO emergencia_insumos (emergencia_id, insumo_id, cantidad) VALUES (@ServicioId, @InsumoId, @Cantidad)",
                        new { ServicioId = id, ins.InsumoId, ins.Cantidad }, transaction);
                }

                transaction.Commit();
            }
            catch
            {
                transaction.Rollback();
                throw;
            }

            var actualizada = await ObtenerEmergenciaPorIdAsync(id);
            return actualizada;
        }

        public async Task<bool> CambiarEstadoAsync(int id, string estado)
        {
            using var connection = AbrirConexion();

            var actual = await connection.QueryFirstOrDefaultAsync<EmergenciaEstadoRow>(
                "SELECT servicio_id, estado, vehiculo_id, kilometraje_recorrido, formulado_por_id FROM emergencias_servicios WHERE servicio_id = @Id",
                new { Id = id });

            if (actual == null) return false;

            ValidarPropiedadEmergencia(actual);

            var destino = estado?.Trim() ?? string.Empty;

            if (destino == "Inactivo" && actual.Estado == "En proceso")
            {
                throw new ReglaNegocioException(
                    "ESTADO_INVALIDO",
                    "Primero marca el servicio como Terminado antes de desactivarlo.");
            }

            var transicionValida =
                (destino == "Terminado" && actual.Estado == "En proceso") ||
                (destino == "Inactivo" && actual.Estado == "Terminado") ||
                (destino == "Terminado" && actual.Estado == "Inactivo");

            if (!transicionValida)
            {
                throw new ReglaNegocioException(
                    "TRANSICION_INVALIDA",
                    "Cambio de estado no permitido. El orden correcto es: En proceso → Terminado → Inactivo.");
            }

            using var transaction = connection.BeginTransaction();

            try
            {
                await connection.ExecuteAsync(
                    @"UPDATE emergencias_servicios
                      SET estado = @Estado, updated_at = CURRENT_TIMESTAMP
                      WHERE servicio_id = @Id",
                    new { Id = id, Estado = destino }, transaction);

                if (destino == "Terminado" && actual.Estado == "En proceso" && actual.VehiculoId.HasValue)
                {
                    await LiberarVehiculoAsync(connection, transaction, actual.VehiculoId.Value);
                }

                // Al dar de baja se devuelven los insumos al catálogo; al reactivar se
                // vuelven a descontar.
                if ((destino == "Inactivo" && actual.Estado == "Terminado") ||
                    (destino == "Terminado" && actual.Estado == "Inactivo"))
                {
                    var insumos = await connection.QueryAsync<(int InsumoId, int Cantidad)>(
                        "SELECT insumo_id, cantidad FROM emergencia_insumos WHERE emergencia_id = @Id",
                        new { Id = id }, transaction);

                    foreach (var ins in insumos)
                    {
                        if (destino == "Inactivo")
                        {
                            await connection.ExecuteAsync(
                                "UPDATE cat_insumos SET cantidad_disponible = cantidad_disponible + @Cantidad WHERE insumo_id = @InsumoId",
                                new { ins.InsumoId, ins.Cantidad }, transaction);
                        }
                        else
                        {
                            await connection.ExecuteAsync(
                                "UPDATE cat_insumos SET cantidad_disponible = GREATEST(0, cantidad_disponible - @Cantidad) WHERE insumo_id = @InsumoId",
                                new { ins.InsumoId, ins.Cantidad }, transaction);
                        }
                    }
                }

                transaction.Commit();
            }
            catch
            {
                transaction.Rollback();
                throw;
            }

            return true;
        }

        public async Task<AsignacionEmergenciaDto> CrearAsignacionAsync(AsignacionEmergenciaCreateDto dto, Guid adminId)
        {
            if (dto == null) throw new ReglaNegocioException("ASIGNACION_INVALIDA", "Datos de asignación inválidos.");
            if (dto.VehiculoId <= 0) throw new ReglaNegocioException("UNIDAD_OBLIGATORIA", "Selecciona una unidad activa.");
            if (dto.PilotoPersonalId == Guid.Empty || dto.CamilleroPersonalId == Guid.Empty)
                throw new ReglaNegocioException("PERSONAL_OBLIGATORIO", "Selecciona piloto y camillero.");
            if (dto.PilotoPersonalId == dto.CamilleroPersonalId)
                throw new ReglaNegocioException("PERSONAL_DUPLICADO", "El piloto y el camillero deben ser personas distintas.");

            var tipo = (dto.TipoServicio ?? string.Empty).Trim();
            var tiposPermitidos = new[] { "Traslado", "Papelería", "Prevención", "Capacitaciones" };
            if (!tiposPermitidos.Contains(tipo, StringComparer.OrdinalIgnoreCase))
                throw new ReglaNegocioException("TIPO_INVALIDO", "Selecciona un tipo de servicio válido.");

            using var connection = AbrirConexion();

            var vehiculo = await ObtenerVehiculoAsync(connection, dto.VehiculoId, null);
            if (vehiculo.Estado != "Activo" || vehiculo.EstadoOperativo != "Operativa")
            {
                throw new ReglaNegocioException(
                    "UNIDAD_NO_DISPONIBLE",
                    $"La unidad {ResolverNombreVehiculo(vehiculo)} no está activa o no está operativa.");
            }

            var usuarios = (await connection.QueryAsync<AsignacionUsuarioRow>(
                @"SELECT u.usuario_id AS UsuarioId,
                         u.personal_id AS PersonalId,
                         COALESCE(
                             NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido)), ''),
                             u.username
                         ) AS Nombre
                  FROM usuarios u
                  LEFT JOIN personal p ON p.personal_id = u.personal_id
                  WHERE u.personal_id IN (@PilotoId, @CamilleroId)
                    AND COALESCE(u.estado, true) = true
                    AND COALESCE(u.bloqueada, false) = false",
                new { PilotoId = dto.PilotoPersonalId, CamilleroId = dto.CamilleroPersonalId })).ToList();

            var piloto = usuarios.FirstOrDefault(u => u.PersonalId == dto.PilotoPersonalId);
            var camillero = usuarios.FirstOrDefault(u => u.PersonalId == dto.CamilleroPersonalId);
            if (piloto == null || camillero == null)
                throw new ReglaNegocioException("PERSONAL_NO_DISPONIBLE", "El piloto o el camillero seleccionado ya no está disponible.");

            var roles = (await connection.QueryAsync<RolServicioRow>(
                "SELECT rol_servicio_id AS RolServicioId, nombre AS Nombre FROM cat_roles_servicio")).ToList();
            int? RolId(string nombre) => roles
                .Where(r => NormalizarRol(r.Nombre) == nombre)
                .Select(r => (int?)r.RolServicioId)
                .FirstOrDefault();

            using var transaction = connection.BeginTransaction();
            int asignacionId;
            try
            {
                asignacionId = await connection.ExecuteScalarAsync<int>(
                    @"INSERT INTO asignaciones_emergencias
                        (vehiculo_id, piloto_usuario_id, camillero_usuario_id, tipo_servicio, descripcion, fecha_programada)
                      VALUES
                        (@VehiculoId, @PilotoUsuarioId, @CamilleroUsuarioId, @TipoServicio, @Descripcion, @FechaProgramada)
                      RETURNING id",
                    new
                    {
                        dto.VehiculoId,
                        PilotoUsuarioId = piloto.UsuarioId,
                        CamilleroUsuarioId = camillero.UsuarioId,
                        TipoServicio = tipo,
                        Descripcion = string.IsNullOrWhiteSpace(dto.Descripcion) ? null : dto.Descripcion.Trim(),
                        FechaProgramada = GuatemalaTime.Today,
                    }, transaction);

                var unidad = ResolverNombreVehiculo(vehiculo);
                var descripcion = string.IsNullOrWhiteSpace(dto.Descripcion) ? null : dto.Descripcion.Trim();

                foreach (var (usuario, rol) in new[] { (piloto, "Piloto"), (camillero, "Camillero") })
                {
                    var mensaje = $"Se te asignó el rol de {rol} para un servicio de {tipo} con la unidad {unidad}.";
                    if (descripcion != null)
                        mensaje += $" Descripción: {descripcion}";

                    await NotificacionWriter.InsertarAsync(
                        connection,
                        transaction,
                        usuario.UsuarioId,
                        "servicio_asignado",
                        "Servicio asignado",
                        mensaje,
                        "emergencias",
                        asignacionId,
                        $"servicio-asignado:{asignacionId}:{usuario.UsuarioId}");
                }

                transaction.Commit();
            }
            catch
            {
                transaction.Rollback();
                throw;
            }

            var creada = await connection.QueryFirstAsync<AsignacionEmergenciaRow>(
                @"SELECT a.id AS Id, a.vehiculo_id AS VehiculoId,
                         COALESCE(NULLIF(TRIM(v.no_unidad), ''), NULLIF(TRIM(v.codigo), ''), TRIM(CONCAT_WS(' ', v.marca, v.modelo))) AS Unidad,
                         a.piloto_usuario_id AS PilotoUsuarioId, pu.personal_id AS PilotoPersonalId,
                         COALESCE(NULLIF(TRIM(CONCAT_WS(' ', pp.primer_nombre, pp.segundo_nombre, pp.primer_apellido, pp.segundo_apellido)), ''), pu.username) AS PilotoNombre,
                         a.camillero_usuario_id AS CamilleroUsuarioId, cu.personal_id AS CamilleroPersonalId,
                         COALESCE(NULLIF(TRIM(CONCAT_WS(' ', cp.primer_nombre, cp.segundo_nombre, cp.primer_apellido, cp.segundo_apellido)), ''), cu.username) AS CamilleroNombre,
                         a.tipo_servicio AS TipoServicio, a.descripcion AS Descripcion,
                         a.created_at AS CreatedAt,
                         COALESCE(a.fecha_programada, a.created_at::date) AS FechaProgramada,
                         a.fecha_realizacion AS CompletadaEn,
                         a.reactivada_en AS ReactivadaEn
                  FROM asignaciones_emergencias a
                  JOIN vehiculos v ON v.vehiculo_id = a.vehiculo_id
                  JOIN usuarios pu ON pu.usuario_id = a.piloto_usuario_id
                  LEFT JOIN personal pp ON pp.personal_id = pu.personal_id
                  JOIN usuarios cu ON cu.usuario_id = a.camillero_usuario_id
                  LEFT JOIN personal cp ON cp.personal_id = cu.personal_id
                  WHERE a.id = @Id", new { Id = asignacionId });

            var resultado = ToAsignacionDto(creada);
            resultado.PilotoRolServicioId = RolId("piloto");
            resultado.CamilleroRolServicioId = RolId("camillero");
            return resultado;
        }

        public async Task<List<AsignacionEmergenciaDto>> ListarAsignacionesAsync()
        {
            using var connection = AbrirConexion();
            var rows = await connection.QueryAsync<AsignacionEmergenciaRow>(
                @"SELECT a.id AS Id, a.vehiculo_id AS VehiculoId,
                         COALESCE(NULLIF(TRIM(v.no_unidad), ''), NULLIF(TRIM(v.codigo), ''), TRIM(CONCAT_WS(' ', v.marca, v.modelo))) AS Unidad,
                         a.piloto_usuario_id AS PilotoUsuarioId, pu.personal_id AS PilotoPersonalId,
                         COALESCE(NULLIF(TRIM(CONCAT_WS(' ', pp.primer_nombre, pp.segundo_nombre, pp.primer_apellido, pp.segundo_apellido)), ''), pu.username) AS PilotoNombre,
                         (SELECT rol_servicio_id FROM cat_roles_servicio WHERE LOWER(nombre) = 'piloto' LIMIT 1) AS PilotoRolServicioId,
                         a.camillero_usuario_id AS CamilleroUsuarioId, cu.personal_id AS CamilleroPersonalId,
                         COALESCE(NULLIF(TRIM(CONCAT_WS(' ', cp.primer_nombre, cp.segundo_nombre, cp.primer_apellido, cp.segundo_apellido)), ''), cu.username) AS CamilleroNombre,
                         (SELECT rol_servicio_id FROM cat_roles_servicio WHERE LOWER(nombre) = 'camillero' LIMIT 1) AS CamilleroRolServicioId,
                         a.tipo_servicio AS TipoServicio, a.descripcion AS Descripcion,
                         a.created_at AS CreatedAt,
                         COALESCE(a.fecha_programada, a.created_at::date) AS FechaProgramada,
                         a.fecha_realizacion AS CompletadaEn,
                         a.reactivada_en AS ReactivadaEn
                  FROM asignaciones_emergencias a
                  JOIN vehiculos v ON v.vehiculo_id = a.vehiculo_id
                  JOIN usuarios pu ON pu.usuario_id = a.piloto_usuario_id
                  LEFT JOIN personal pp ON pp.personal_id = pu.personal_id
                  JOIN usuarios cu ON cu.usuario_id = a.camillero_usuario_id
                  LEFT JOIN personal cp ON cp.personal_id = cu.personal_id
                  ORDER BY a.created_at DESC
                  LIMIT 200");
            return rows.Select(ToAsignacionDto).ToList();
        }

        public async Task<List<AsignacionEmergenciaDto>> ListarMisAsignacionesAsync(Guid usuarioId)
        {
            if (usuarioId == Guid.Empty) return new List<AsignacionEmergenciaDto>();

            using var connection = AbrirConexion();
            var rows = await connection.QueryAsync<AsignacionEmergenciaRow>(
                @"SELECT a.id AS Id, a.vehiculo_id AS VehiculoId,
                         COALESCE(NULLIF(TRIM(v.no_unidad), ''), NULLIF(TRIM(v.codigo), ''), TRIM(CONCAT_WS(' ', v.marca, v.modelo))) AS Unidad,
                         a.piloto_usuario_id AS PilotoUsuarioId, pu.personal_id AS PilotoPersonalId,
                         COALESCE(NULLIF(TRIM(CONCAT_WS(' ', pp.primer_nombre, pp.segundo_nombre, pp.primer_apellido, pp.segundo_apellido)), ''), pu.username) AS PilotoNombre,
                         (SELECT rol_servicio_id FROM cat_roles_servicio WHERE LOWER(nombre) = 'piloto' LIMIT 1) AS PilotoRolServicioId,
                         a.camillero_usuario_id AS CamilleroUsuarioId, cu.personal_id AS CamilleroPersonalId,
                         COALESCE(NULLIF(TRIM(CONCAT_WS(' ', cp.primer_nombre, cp.segundo_nombre, cp.primer_apellido, cp.segundo_apellido)), ''), cu.username) AS CamilleroNombre,
                         (SELECT rol_servicio_id FROM cat_roles_servicio WHERE LOWER(nombre) = 'camillero' LIMIT 1) AS CamilleroRolServicioId,
                         a.tipo_servicio AS TipoServicio, a.descripcion AS Descripcion,
                         a.created_at AS CreatedAt,
                         COALESCE(a.fecha_programada, a.created_at::date) AS FechaProgramada,
                         a.fecha_realizacion AS CompletadaEn,
                         a.reactivada_en AS ReactivadaEn
                  FROM asignaciones_emergencias a
                  JOIN vehiculos v ON v.vehiculo_id = a.vehiculo_id
                  JOIN usuarios pu ON pu.usuario_id = a.piloto_usuario_id
                  LEFT JOIN personal pp ON pp.personal_id = pu.personal_id
                  JOIN usuarios cu ON cu.usuario_id = a.camillero_usuario_id
                  LEFT JOIN personal cp ON cp.personal_id = cu.personal_id
                  WHERE a.piloto_usuario_id = @UsuarioId OR a.camillero_usuario_id = @UsuarioId
                  ORDER BY a.created_at DESC
                  LIMIT 50", new { UsuarioId = usuarioId });
            return rows.Select(ToAsignacionDto).ToList();
        }

        public async Task ReenviarAsignacionAsync(int id)
        {
            using var connection = AbrirConexion();

            var asignacion = await connection.QueryFirstOrDefaultAsync<AsignacionEmergenciaRow>(
                @"SELECT a.id AS Id, a.vehiculo_id AS VehiculoId,
                         COALESCE(NULLIF(TRIM(v.no_unidad), ''), NULLIF(TRIM(v.codigo), ''), TRIM(CONCAT_WS(' ', v.marca, v.modelo))) AS Unidad,
                         a.piloto_usuario_id AS PilotoUsuarioId,
                         a.camillero_usuario_id AS CamilleroUsuarioId,
                         a.tipo_servicio AS TipoServicio, a.descripcion AS Descripcion,
                         COALESCE(a.fecha_programada, a.created_at::date) AS FechaProgramada,
                         a.fecha_realizacion AS CompletadaEn
                  FROM asignaciones_emergencias a
                  JOIN vehiculos v ON v.vehiculo_id = a.vehiculo_id
                  WHERE a.id = @Id", new { Id = id });

            if (asignacion == null)
            {
                throw new ReglaNegocioException("ASIGNACION_NO_EXISTE", "La asignación ya no existe.");
            }

            using var transaction = connection.BeginTransaction();
            try
            {
                await connection.ExecuteAsync(
                    @"UPDATE asignaciones_emergencias
                         SET reactivada_en = CURRENT_TIMESTAMP
                       WHERE id = @Id", new { Id = id }, transaction);

                var descripcion = string.IsNullOrWhiteSpace(asignacion.Descripcion) ? null : asignacion.Descripcion.Trim();
                foreach (var (usuario, rol) in new[] { (asignacion.PilotoUsuarioId, "Piloto"), (asignacion.CamilleroUsuarioId, "Camillero") })
                {
                    var mensaje = $"Se te reenvió el rol de {rol} para un servicio de {asignacion.TipoServicio} con la unidad {asignacion.Unidad}.";
                    if (descripcion != null)
                        mensaje += $" Descripción: {descripcion}";

                    await NotificacionWriter.InsertarAsync(
                        connection, transaction, usuario,
                        "servicio_asignado", "Servicio asignado",
                        mensaje, "emergencias", id, $"servicio-asignado:{id}:{usuario}");
                }

                transaction.Commit();
            }
            catch
            {
                transaction.Rollback();
                throw;
            }
        }

        public async Task<string> ObtenerSiguienteIncidenteAsync()
        {
            using var connection = AbrirConexion();

            var anioActual = GuatemalaTime.Now.Year;
            var sqlUltimo = @"
                SELECT numero_incidente 
                FROM emergencias_servicios 
                WHERE numero_incidente LIKE @Pattern 
                ORDER BY servicio_id DESC 
                LIMIT 1;";

            var ultimoCodigo = await connection.QueryFirstOrDefaultAsync<string>(
                sqlUltimo, 
                new { Pattern = $"INC-{anioActual}-%" });

            int siguienteNumero = 1;
            if (!string.IsNullOrEmpty(ultimoCodigo))
            {
                var partes = ultimoCodigo.Split('-');
                if (partes.Length == 3 && int.TryParse(partes[2], out int actual))
                {
                    siguienteNumero = actual + 1;
                }
            }

            return $"INC-{anioActual}-{siguienteNumero:D3}";
        }
    }
}
