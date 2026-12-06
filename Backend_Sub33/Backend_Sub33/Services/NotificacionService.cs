using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Dapper;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Backend_Sub33.Data;
using Backend_Sub33.DTOs.Notificaciones;
using Backend_Sub33.Helpers;

namespace Backend_Sub33.Services
{
    public interface INotificacionService
    {
        Task<NotificacionesResumenDto> ObtenerNotificacionesAsync(Guid usuarioId);
        Task<bool> MarcarLeidaAsync(int notificacionId, Guid usuarioId);
        Task<bool> MarcarTodasLeidasAsync(Guid usuarioId);
    }

    public class NotificacionService : INotificacionService
    {
        private readonly AppDbContext _context;
        private readonly IVehiculoService _vehiculoService;

        public NotificacionService(AppDbContext context, IVehiculoService vehiculoService)
        {
            _context = context;
            _vehiculoService = vehiculoService;
        }

        // Abre una conexión propia e independiente de la que administra EF Core.
        // Antes se reutilizaba _context.Database.GetDbConnection() y el `using`
        // de los métodos terminaba desechando la conexión compartida del
        // DbContext, provocando ObjectDisposedException en lecturas posteriores.
        private System.Data.Common.DbConnection AbrirConexion()
        {
            var connectionString = _context.Database.GetConnectionString()
                ?? throw new InvalidOperationException("No se encontró la cadena de conexión de la base de datos.");
            var connection = new NpgsqlConnection(connectionString);
            connection.Open();
            return connection;
        }

        // Genera recordatorios diarios idempotentes: una vez al día por unidad y
        // por tipo (km o fecha), para cada usuario activo. Se ejecuta al leer
        // notificaciones, así funciona como "recordar diariamente" sin cron.
        public async Task GenerarNotificacionesMantenimientoAsync()
        {
            List<Guid> usuarios;
            try
            {
                usuarios = await _context.Usuarios
                    .Where(u => u.Estado && !u.Bloqueada)
                    .Select(u => u.UsuarioId)
                    .ToListAsync();
            }
            catch
            {
                return; // No hay usuarios o no se pudo leer; no bloquear el flujo.
            }

            if (usuarios.Count == 0) return;

            List<DTOs.Vehiculos.AlertaMantenimientoDto> alertas;
            try
            {
                alertas = await _vehiculoService.GetAlertasMantenimientoAsync();
            }
            catch
            {
                return;
            }

            if (alertas.Count == 0) return;

            var hoy = GuatemalaTime.Now.ToString("yyyyMMdd");

            using var connection = AbrirConexion();
            foreach (var alerta in alertas)
            {
                var clave = $"mant:{alerta.VehiculoId}:{alerta.Tipo}:{hoy}";
                foreach (var usuarioId in usuarios)
                {
                    await connection.ExecuteAsync(
                        @"INSERT INTO notificaciones
                            (usuario_id, tipo, titulo, mensaje, modulo, entidad_id, clave_unica)
                          VALUES
                            (@UsuarioId, @Tipo, @Titulo, @Mensaje, 'vehiculos', @EntidadId, @ClaveUnica)
                          ON CONFLICT (usuario_id, clave_unica) WHERE clave_unica IS NOT NULL DO NOTHING",
                        new
                        {
                            UsuarioId = usuarioId,
                            Tipo = alerta.Tipo,
                            Titulo = "Mantenimiento próximo",
                            Mensaje = alerta.Mensaje,
                            EntidadId = alerta.VehiculoId,
                            ClaveUnica = clave,
                        });
                }
            }
        }

        public async Task<NotificacionesResumenDto> ObtenerNotificacionesAsync(Guid usuarioId)
        {
            if (usuarioId == Guid.Empty)
            {
                return new NotificacionesResumenDto();
            }

            await GenerarNotificacionesMantenimientoAsync();

            using var connection = AbrirConexion();
            var items = (await connection.QueryAsync<NotificacionDto>(
                @"SELECT notificacion_id, tipo, titulo, mensaje, modulo, entidad_id,
                         leida, created_at
                  FROM notificaciones
                  WHERE usuario_id = @UsuarioId
                  ORDER BY created_at DESC
                  LIMIT 50",
                new { UsuarioId = usuarioId })).ToList();

            var noLeidas = items.Count(n => !n.Leida);

            return new NotificacionesResumenDto { Items = items, NoLeidas = noLeidas };
        }

        public async Task<bool> MarcarLeidaAsync(int notificacionId, Guid usuarioId)
        {
            using var connection = AbrirConexion();
            var filas = await connection.ExecuteAsync(
                @"UPDATE notificaciones SET leida = TRUE
                  WHERE notificacion_id = @NotificacionId AND usuario_id = @UsuarioId",
                new { NotificacionId = notificacionId, UsuarioId = usuarioId });
            return filas > 0;
        }

        public async Task<bool> MarcarTodasLeidasAsync(Guid usuarioId)
        {
            using var connection = AbrirConexion();
            var filas = await connection.ExecuteAsync(
                @"UPDATE notificaciones SET leida = TRUE WHERE usuario_id = @UsuarioId AND leida = FALSE",
                new { UsuarioId = usuarioId });
            return filas >= 0;
        }
    }

    // Escritor sin dependencias usado por otros servicios (p. ej. VehiculoService)
    // para insertar notificaciones dentro de su propia transacción. Se mantiene
    // aquí para centralizar el SQL y evitar una dependencia circular con
    // INotificacionService.
    public static class NotificacionWriter
    {
        public static Task InsertarAsync(
            System.Data.Common.DbConnection connection,
            System.Data.Common.DbTransaction? transaction,
            Guid usuarioId,
            string tipo,
            string titulo,
            string mensaje,
            string? modulo,
            int? entidadId,
            string? claveUnica)
        {
            return connection.ExecuteAsync(
                @"INSERT INTO notificaciones
                    (usuario_id, tipo, titulo, mensaje, modulo, entidad_id, clave_unica)
                  VALUES
                    (@UsuarioId, @Tipo, @Titulo, @Mensaje, @Modulo, @EntidadId, @ClaveUnica)
                  ON CONFLICT (usuario_id, clave_unica) WHERE clave_unica IS NOT NULL DO NOTHING",
                new
                {
                    UsuarioId = usuarioId,
                    Tipo = tipo,
                    Titulo = titulo,
                    Mensaje = mensaje,
                    Modulo = modulo,
                    EntidadId = entidadId,
                    ClaveUnica = claveUnica,
                },
                transaction);
        }
    }
}
