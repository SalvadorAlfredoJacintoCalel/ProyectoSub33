using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Dapper;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Backend_Sub33.Data;
using Backend_Sub33.DTOs.SolicitudesEdicion;

namespace Backend_Sub33.Services
{
    public sealed class SolicitudEdicionDuplicadaException : Exception
    {
        public SolicitudEdicionDuplicadaException(string message) : base(message)
        {
        }
    }

    public interface ISolicitudEdicionService
    {
        Task<SolicitudEdicionDto> CrearAsync(string modulo, int entidadId, Guid solicitanteId, string? solicitanteNombre, string motivo);
        Task<List<SolicitudEdicionDto>> ListarPendientesAsync();
        Task<List<SolicitudEdicionDto>> ListarMiasAsync(Guid solicitanteId);
        Task<SolicitudEdicionDto?> AprobarAsync(int solicitudId, Guid adminId);
        Task<SolicitudEdicionDto?> RechazarAsync(int solicitudId, Guid adminId);
        Task<bool> TieneAprobadaVigenteAsync(string modulo, int entidadId, Guid solicitanteId);
        Task<bool> ConsumirAsync(string modulo, int entidadId, Guid solicitanteId);
    }

    public class SolicitudEdicionService : ISolicitudEdicionService
    {
        private readonly AppDbContext _context;

        public SolicitudEdicionService(AppDbContext context)
        {
            _context = context;
        }

        private System.Data.Common.DbConnection AbrirConexion()
        {
            var connectionString = _context.Database.GetConnectionString()
                ?? throw new InvalidOperationException("No se encontró la cadena de conexión de la base de datos.");
            var connection = new NpgsqlConnection(connectionString);
            connection.Open();
            return connection;
        }

        // La tabla real `solicitudes_edicion` guarda `usuario_solicitante_id` y
        // `admin_aprobador_id` como enteros, mientras que `usuarios.usuario_id` es UUID.
        // Para no alterar el esquema, se usa una clave entera determinista derivada del
        // UUID. Es estable entre peticiones y permite listar/consumir por el mismo usuario.
        private static int ClaveUsuario(Guid usuarioId)
        {
            if (usuarioId == Guid.Empty) return 0;
            var bytes = usuarioId.ToByteArray();
            return BitConverter.ToInt32(bytes, 0);
        }

        private static string ModuloLegible(string modulo) => (modulo ?? string.Empty).ToLowerInvariant() switch
        {
            "emergencias" => "Emergencias",
            "vehiculos" => "Vehículos",
            "inventario" => "Inventario",
            "finanzas" => "Finanzas",
            "donaciones" => "Donaciones",
            "personal" => "Personal",
            "cupones" => "Cupones",
            _ => modulo ?? string.Empty,
        };

        // El modal del solicitante antepone la referencia legible entre corchetes
        // (p. ej. "[INC-2026-072] Corregir hora de salida"). Se usa para la
        // notificación de confirmación y para los resúmenes de auditoría.
        private static string ReferenciaLegible(string modulo, int entidadId, string? motivo)
        {
            if (!string.IsNullOrWhiteSpace(motivo))
            {
                var texto = motivo.TrimStart();
                if (texto.StartsWith('['))
                {
                    var fin = texto.IndexOf(']');
                    if (fin > 1)
                    {
                        var referencia = texto[1..fin].Trim();
                        if (referencia.Length > 0) return referencia;
                    }
                }
            }

            return (modulo ?? string.Empty).ToLowerInvariant() switch
            {
                "emergencias" => $"INC #{entidadId}",
                "cupones" => $"Cupón #{entidadId}",
                "vehiculos" => $"Vehículo #{entidadId}",
                "inventario" => $"Ítem #{entidadId}",
                "finanzas" => $"Transacción #{entidadId}",
                "donaciones" => $"Donación #{entidadId}",
                "personal" => $"Miembro #{entidadId}",
                _ => $"Registro #{entidadId}",
            };
        }

        private const string Columnas = @"
            id AS ""SolicitudId"",
            modulo AS ""Modulo"",
            registro_id AS ""EntidadId"",
            usuario_solicitante_id AS ""UsuarioSolicitanteId"",
            motivo AS ""Motivo"",
            CASE LOWER(estado)
                WHEN 'pendiente' THEN 'Pendiente'
                WHEN 'aprobada' THEN 'Aprobada'
                WHEN 'rechazada' THEN 'Rechazada'
                WHEN 'usada' THEN 'Usada'
                ELSE estado
            END AS ""Estado"",
            admin_aprobador_id AS ""AdminAprobadorId"",
            fecha_solicitud AS ""CreatedAt"",
            fecha_resolucion AS ""AprobadaEn"",
            CASE WHEN fecha_resolucion IS NULL THEN NULL
                 ELSE fecha_resolucion + INTERVAL '1 hour' END AS ""ExpiraEn""";

        private sealed class SolicitudRow
        {
            public int SolicitudId { get; set; }
            public string Modulo { get; set; } = string.Empty;
            public int EntidadId { get; set; }
            public int UsuarioSolicitanteId { get; set; }
            public string Motivo { get; set; } = string.Empty;
            public string Estado { get; set; } = string.Empty;
            public int? AdminAprobadorId { get; set; }
            public DateTime CreatedAt { get; set; }
            public DateTime? AprobadaEn { get; set; }
            public DateTime? ExpiraEn { get; set; }
        }

        private sealed class UsuarioMapa
        {
            public Guid Id { get; set; }
            public string? Nombre { get; set; }
        }

        private sealed class SolicitudVigenteRow
        {
            public int Id { get; set; }
            public string Estado { get; set; } = string.Empty;
        }

        // Mapa entero -> usuario real (para devolver solicitante/aprobador al frontend).
        private async Task<Dictionary<int, (Guid Id, string? Nombre)>> MapaUsuariosAsync()
        {
            using var connection = AbrirConexion();
            var usuarios = (await connection.QueryAsync<UsuarioMapa>(
                @"SELECT u.usuario_id AS Id,
                         COALESCE(NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido)), ''), u.username) AS Nombre
                  FROM usuarios u
                  LEFT JOIN personal p ON p.personal_id = u.personal_id")).ToList();

            var mapa = new Dictionary<int, (Guid, string?)>();
            foreach (var u in usuarios)
            {
                var clave = ClaveUsuario(u.Id);
                if (!mapa.ContainsKey(clave))
                {
                    mapa[clave] = (u.Id, u.Nombre);
                }
            }
            return mapa;
        }

        private static SolicitudEdicionDto ToDto(
            SolicitudRow row,
            IReadOnlyDictionary<int, (Guid Id, string? Nombre)>? usuarios)
        {
            Guid? solicitanteId = null;
            string? solicitanteNombre = null;
            if (usuarios != null && usuarios.TryGetValue(row.UsuarioSolicitanteId, out var solicitante))
            {
                solicitanteId = solicitante.Id;
                solicitanteNombre = solicitante.Nombre;
            }

            Guid? aprobadorId = null;
            if (row.AdminAprobadorId.HasValue
                && usuarios != null
                && usuarios.TryGetValue(row.AdminAprobadorId.Value, out var aprobador))
            {
                aprobadorId = aprobador.Id;
            }

            return new SolicitudEdicionDto
            {
                SolicitudId = row.SolicitudId,
                Modulo = row.Modulo,
                EntidadId = row.EntidadId,
                SolicitanteId = solicitanteId,
                SolicitanteNombre = solicitanteNombre,
                Motivo = row.Motivo,
                Estado = row.Estado,
                AprobadaPorId = aprobadorId,
                AprobadaEn = row.AprobadaEn,
                ExpiraEn = row.ExpiraEn,
                CreatedAt = row.CreatedAt,
            };
        }

        private static async Task NotificarAdministradoresAsync(
            System.Data.Common.DbConnection connection,
            int solicitudId,
            string modulo,
            int entidadId,
            string motivo,
            string? solicitanteNombre)
        {
            // La notificación nunca debe impedir que la solicitud se registre.
            try
            {
                var admins = (await connection.QueryAsync<Guid>(
                    @"SELECT DISTINCT u.usuario_id
                      FROM usuario_roles ur
                      JOIN roles r ON r.rol_id = ur.rol_id
                      JOIN usuarios u ON u.usuario_id = ur.usuario_id
                      WHERE LOWER(r.nombre) IN ('admin', 'administrador')
                        AND COALESCE(u.estado, true) = true
                        AND COALESCE(u.bloqueada, false) = false")).ToList();

                if (admins.Count == 0) return;

                var referencia = ReferenciaLegible(modulo, entidadId, motivo);
                var mensaje = $"{solicitanteNombre ?? "Un usuario"} solicita autorización para editar {referencia} en {ModuloLegible(modulo)}. Motivo: {motivo}";
                var clave = $"solicitud_edicion:{solicitudId}";

                foreach (var adminId in admins)
                {
                    await NotificacionWriter.InsertarAsync(
                        connection,
                        null,
                        adminId,
                        "solicitud_edicion",
                        "Solicitud de edición pendiente",
                        mensaje,
                        modulo,
                        entidadId,
                        clave);
                }
            }
            catch
            {
                // Silencioso a propósito: la notificación es complementaria.
            }
        }

        public async Task<SolicitudEdicionDto> CrearAsync(string modulo, int entidadId, Guid solicitanteId, string? solicitanteNombre, string motivo)
        {
            if (solicitanteId == Guid.Empty)
            {
                throw new InvalidOperationException("No se pudo identificar al usuario que envía la solicitud.");
            }

            var moduloNormalizado = (modulo ?? string.Empty).Trim().ToLowerInvariant();
            using var connection = AbrirConexion();

            var claveSolicitante = ClaveUsuario(solicitanteId);

            // Evita duplicar solicitudes del mismo usuario sobre el mismo registro:
            // una pendiente ya enviada o una edición aprobada aún vigente (1 hora).
            var existente = await connection.QueryFirstOrDefaultAsync<SolicitudVigenteRow>(
                @"SELECT id AS Id,
                         CASE LOWER(estado)
                             WHEN 'pendiente' THEN 'Pendiente'
                             WHEN 'aprobada' THEN 'Aprobada'
                             ELSE estado
                         END AS Estado
                  FROM solicitudes_edicion
                  WHERE modulo = @Modulo AND registro_id = @EntidadId
                    AND usuario_solicitante_id = @SolicitanteClave
                    AND (
                        LOWER(estado) = 'pendiente'
                        OR (
                            LOWER(estado) = 'aprobada'
                            AND (fecha_resolucion IS NULL OR fecha_resolucion + INTERVAL '1 hour' > CURRENT_TIMESTAMP)
                        )
                    )
                  ORDER BY id DESC
                  LIMIT 1",
                new { Modulo = moduloNormalizado, EntidadId = entidadId, SolicitanteClave = claveSolicitante });

            if (existente != null)
            {
                if (string.Equals(existente.Estado, "Pendiente", StringComparison.OrdinalIgnoreCase))
                {
                    throw new SolicitudEdicionDuplicadaException(
                        "Ya enviaste una solicitud para este registro. Espera a que un administrador la autorice.");
                }

                throw new SolicitudEdicionDuplicadaException(
                    "Ya tienes una edición autorizada para este registro. Usa el botón Editar antes de que expire.");
            }

            var id = await connection.ExecuteScalarAsync<int>(
                @"INSERT INTO solicitudes_edicion
                    (modulo, registro_id, usuario_solicitante_id, motivo, estado, fecha_solicitud)
                  VALUES
                    (@Modulo, @EntidadId, @SolicitanteClave, @Motivo, 'Pendiente', CURRENT_TIMESTAMP)
                  RETURNING id",
                new
                {
                    Modulo = moduloNormalizado,
                    EntidadId = entidadId,
                    SolicitanteClave = claveSolicitante,
                    Motivo = motivo,
                });

            await NotificarAdministradoresAsync(connection, id, moduloNormalizado, entidadId, motivo, solicitanteNombre);

            var row = await connection.QueryFirstAsync<SolicitudRow>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE id = @Id", new { Id = id });

            var usuarios = await MapaUsuariosAsync();
            return ToDto(row, usuarios);
        }

        public async Task<List<SolicitudEdicionDto>> ListarPendientesAsync()
        {
            using var connection = AbrirConexion();
            var rows = (await connection.QueryAsync<SolicitudRow>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE LOWER(estado) = 'pendiente' ORDER BY fecha_solicitud ASC")).ToList();

            var usuarios = await MapaUsuariosAsync();
            return rows.Select(r => ToDto(r, usuarios)).ToList();
        }

        public async Task<List<SolicitudEdicionDto>> ListarMiasAsync(Guid solicitanteId)
        {
            if (solicitanteId == Guid.Empty) return new List<SolicitudEdicionDto>();

            using var connection = AbrirConexion();
            var rows = (await connection.QueryAsync<SolicitudRow>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE usuario_solicitante_id = @SolicitanteClave ORDER BY fecha_solicitud DESC",
                new { SolicitanteClave = ClaveUsuario(solicitanteId) })).ToList();

            var usuarios = await MapaUsuariosAsync();
            return rows.Select(r => ToDto(r, usuarios)).ToList();
        }

        public async Task<SolicitudEdicionDto?> AprobarAsync(int solicitudId, Guid adminId)
        {
            using var connection = AbrirConexion();

            var row = await connection.QueryFirstOrDefaultAsync<SolicitudRow>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE id = @Id", new { Id = solicitudId });
            if (row == null) return null;
            if (!string.Equals(row.Estado, "Pendiente", StringComparison.OrdinalIgnoreCase)) return ToDto(row, await MapaUsuariosAsync());

            var claveAdmin = adminId == Guid.Empty ? (int?)null : ClaveUsuario(adminId);

            // Aprobar esta solicitud y cerrar (Rechazada) las demás pendientes del
            // mismo solicitante sobre el mismo registro.
            await connection.ExecuteAsync(
                @"UPDATE solicitudes_edicion
                  SET estado = 'Aprobada', admin_aprobador_id = @AdminClave, fecha_resolucion = CURRENT_TIMESTAMP
                  WHERE id = @Id",
                new { Id = solicitudId, AdminClave = claveAdmin });

            await connection.ExecuteAsync(
                @"UPDATE solicitudes_edicion
                  SET estado = 'Rechazada', fecha_resolucion = CURRENT_TIMESTAMP
                  WHERE LOWER(estado) = 'pendiente'
                    AND modulo = @Modulo AND registro_id = @EntidadId AND usuario_solicitante_id = @SolicitanteClave
                    AND id <> @Id",
                new
                {
                    Id = solicitudId,
                    Modulo = row.Modulo,
                    EntidadId = row.EntidadId,
                    SolicitanteClave = row.UsuarioSolicitanteId,
                });

            // Notifica al solicitante que ya puede editar una única vez.
            try
            {
                var usuarios = await MapaUsuariosAsync();
                if (usuarios.TryGetValue(row.UsuarioSolicitanteId, out var solicitante))
                {
                    var referencia = ReferenciaLegible(row.Modulo, row.EntidadId, row.Motivo);
                    await NotificacionWriter.InsertarAsync(
                        connection,
                        null,
                        solicitante.Id,
                        "solicitud-edicion-aprobada",
                        "Confirmación de edición aprobada",
                        $"Confirmación de edición aprobada para {referencia} en {ModuloLegible(row.Modulo)}. Tienes 1 edición disponible.",
                        row.Modulo,
                        row.EntidadId,
                        $"solicitud-edicion-aprobada:{solicitudId}");
                }
            }
            catch
            {
                // Complementario.
            }

            var actualizada = await connection.QueryFirstOrDefaultAsync<SolicitudRow>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE id = @Id", new { Id = solicitudId });

            return actualizada == null ? null : ToDto(actualizada, await MapaUsuariosAsync());
        }

        public async Task<SolicitudEdicionDto?> RechazarAsync(int solicitudId, Guid adminId)
        {
            using var connection = AbrirConexion();

            var row = await connection.QueryFirstOrDefaultAsync<SolicitudRow>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE id = @Id", new { Id = solicitudId });
            if (row == null) return null;

            if (!string.Equals(row.Estado, "Pendiente", StringComparison.OrdinalIgnoreCase))
            {
                return ToDto(row, await MapaUsuariosAsync());
            }

            var claveAdmin = adminId == Guid.Empty ? (int?)null : ClaveUsuario(adminId);

            await connection.ExecuteAsync(
                @"UPDATE solicitudes_edicion
                  SET estado = 'Rechazada', admin_aprobador_id = @AdminClave, fecha_resolucion = CURRENT_TIMESTAMP
                  WHERE id = @Id AND LOWER(estado) = 'pendiente'",
                new { Id = solicitudId, AdminClave = claveAdmin });

            try
            {
                var usuarios = await MapaUsuariosAsync();
                if (usuarios.TryGetValue(row.UsuarioSolicitanteId, out var solicitante))
                {
                    var referencia = ReferenciaLegible(row.Modulo, row.EntidadId, row.Motivo);
                    await NotificacionWriter.InsertarAsync(
                        connection,
                        null,
                        solicitante.Id,
                        "solicitud-edicion-rechazada",
                        "Solicitud de edición rechazada",
                        $"Tu solicitud para editar {referencia} en {ModuloLegible(row.Modulo)} fue rechazada.",
                        row.Modulo,
                        row.EntidadId,
                        $"solicitud-edicion-rechazada:{solicitudId}");
                }
            }
            catch
            {
                // Complementario.
            }

            var actualizada = await connection.QueryFirstOrDefaultAsync<SolicitudRow>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE id = @Id", new { Id = solicitudId });

            return actualizada == null ? null : ToDto(actualizada, await MapaUsuariosAsync());
        }

        // Consume la edición única: valida que exista una solicitud Aprobada y no
        // vencida (1 hora desde fecha_resolucion), y la marca como Usada.
        public async Task<bool> TieneAprobadaVigenteAsync(string modulo, int entidadId, Guid solicitanteId)
        {
            if (solicitanteId == Guid.Empty || entidadId <= 0) return false;

            var moduloNormalizado = (modulo ?? string.Empty).Trim().ToLowerInvariant();
            using var connection = AbrirConexion();
            var existe = await connection.ExecuteScalarAsync<int>(
                @"SELECT COUNT(1)
                  FROM solicitudes_edicion
                  WHERE LOWER(estado) = 'aprobada'
                    AND modulo = @Modulo AND registro_id = @EntidadId AND usuario_solicitante_id = @SolicitanteClave
                    AND (fecha_resolucion IS NULL OR fecha_resolucion + INTERVAL '1 hour' > CURRENT_TIMESTAMP)",
                new
                {
                    Modulo = moduloNormalizado,
                    EntidadId = entidadId,
                    SolicitanteClave = ClaveUsuario(solicitanteId),
                });
            return existe > 0;
        }

        public async Task<bool> ConsumirAsync(string modulo, int entidadId, Guid solicitanteId)
        {
            if (solicitanteId == Guid.Empty) return false;

            var moduloNormalizado = (modulo ?? string.Empty).Trim().ToLowerInvariant();
            using var connection = AbrirConexion();
            var filas = await connection.ExecuteAsync(
                @"UPDATE solicitudes_edicion
                  SET estado = 'Usada'
                  WHERE LOWER(estado) = 'aprobada'
                    AND modulo = @Modulo AND registro_id = @EntidadId AND usuario_solicitante_id = @SolicitanteClave
                    AND (fecha_resolucion IS NULL OR fecha_resolucion + INTERVAL '1 hour' > CURRENT_TIMESTAMP)",
                new
                {
                    Modulo = moduloNormalizado,
                    EntidadId = entidadId,
                    SolicitanteClave = ClaveUsuario(solicitanteId),
                });
            return filas > 0;
        }
    }
}
