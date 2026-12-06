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
    public interface ISolicitudEdicionService
    {
        Task<SolicitudEdicionDto> CrearAsync(string modulo, int entidadId, Guid solicitanteId, string? solicitanteNombre, string motivo);
        Task<List<SolicitudEdicionDto>> ListarPendientesAsync();
        Task<List<SolicitudEdicionDto>> ListarMiasAsync(Guid solicitanteId);
        Task<SolicitudEdicionDto?> AprobarAsync(int solicitudId, Guid adminId);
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

        private const string Columnas =
            "solicitud_id, modulo, entidad_id, solicitante_id, solicitante_nombre, motivo, estado, aprobada_por_id, aprobada_en, expira_en, created_at";

        public async Task<SolicitudEdicionDto> CrearAsync(string modulo, int entidadId, Guid solicitanteId, string? solicitanteNombre, string motivo)
        {
            using var connection = AbrirConexion();
            var id = await connection.ExecuteScalarAsync<int>(
                @"INSERT INTO solicitudes_edicion
                    (modulo, entidad_id, solicitante_id, solicitante_nombre, motivo, estado, created_at)
                  VALUES
                    (@Modulo, @EntidadId, @SolicitanteId, @SolicitanteNombre, @Motivo, 'Pendiente', CURRENT_TIMESTAMP)
                  RETURNING solicitud_id",
                new
                {
                    Modulo = modulo,
                    EntidadId = entidadId,
                    SolicitanteId = solicitanteId == Guid.Empty ? (Guid?)null : solicitanteId,
                    SolicitanteNombre = string.IsNullOrWhiteSpace(solicitanteNombre) ? null : solicitanteNombre,
                    Motivo = motivo,
                });

            return (await connection.QueryFirstAsync<SolicitudEdicionDto>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE solicitud_id = @Id", new { Id = id }));
        }

        public async Task<List<SolicitudEdicionDto>> ListarPendientesAsync()
        {
            using var connection = AbrirConexion();
            return (await connection.QueryAsync<SolicitudEdicionDto>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE estado = 'Pendiente' ORDER BY created_at ASC")).ToList();
        }

        public async Task<List<SolicitudEdicionDto>> ListarMiasAsync(Guid solicitanteId)
        {
            using var connection = AbrirConexion();
            return (await connection.QueryAsync<SolicitudEdicionDto>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE solicitante_id = @SolicitanteId ORDER BY created_at DESC",
                new { SolicitanteId = solicitanteId })).ToList();
        }

        public async Task<SolicitudEdicionDto?> AprobarAsync(int solicitudId, Guid adminId)
        {
            using var connection = AbrirConexion();

            var solicitud = await connection.QueryFirstOrDefaultAsync<SolicitudEdicionDto>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE solicitud_id = @Id", new { Id = solicitudId });
            if (solicitud == null) return null;
            if (solicitud.Estado != "Pendiente") return solicitud;

            var expira = DateTime.UtcNow.AddHours(1);

            // Aprueba esta y cierra (Rechazada) las demás solicitudes pendientes del
            // mismo solicitante sobre el mismo registro, resolviendo la notificación
            // para el resto de administradores.
            await connection.ExecuteAsync(
                @"UPDATE solicitudes_edicion
                  SET estado = 'Aprobada', aprobada_por_id = @AdminId, aprobada_en = CURRENT_TIMESTAMP, expira_en = @Expira
                  WHERE solicitud_id = @Id",
                new { Id = solicitudId, AdminId = adminId, Expira = expira });

            await connection.ExecuteAsync(
                @"UPDATE solicitudes_edicion
                  SET estado = 'Rechazada'
                  WHERE estado = 'Pendiente'
                    AND modulo = @Modulo AND entidad_id = @EntidadId AND solicitante_id = @SolicitanteId
                    AND solicitud_id <> @Id",
                new { Id = solicitudId, Modulo = solicitud.Modulo, EntidadId = solicitud.EntidadId, SolicitanteId = solicitud.SolicitanteId });

            return await connection.QueryFirstOrDefaultAsync<SolicitudEdicionDto>(
                $"SELECT {Columnas} FROM solicitudes_edicion WHERE solicitud_id = @Id", new { Id = solicitudId });
        }

        // Consume la edición única: valida que exista una solicitud Aprobada y no
        // vencida, y la marca como Usada (una única edición) dentro de la misma
        // transacción que el guardado del registro.
        public async Task<bool> ConsumirAsync(string modulo, int entidadId, Guid solicitanteId)
        {
            using var connection = AbrirConexion();
            var filas = await connection.ExecuteAsync(
                @"UPDATE solicitudes_edicion
                  SET estado = 'Usada'
                  WHERE estado = 'Aprobada'
                    AND modulo = @Modulo AND entidad_id = @EntidadId AND solicitante_id = @SolicitanteId
                    AND (expira_en IS NULL OR expira_en > CURRENT_TIMESTAMP)",
                new { Modulo = modulo, EntidadId = entidadId, SolicitanteId = solicitanteId });
            return filas > 0;
        }
    }
}
