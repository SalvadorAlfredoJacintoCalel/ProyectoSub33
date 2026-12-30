using System;
using System.Data.Common;
using System.Threading.Tasks;
using Dapper;

namespace Backend_Sub33.Services;

/// <summary>
/// Upsert idempotente de transacciones automáticas de Finanzas por origen
/// (modulo_origen + referencia_origen + tipo). Respeta eliminado_en IS NULL:
/// reutiliza la fila activa o reactiva la fila eliminada para no chocar con
/// uq_finanzas_origen ni duplicar ingresos/gastos.
/// </summary>
public static class FinanzasOrigenHelper
{
    private sealed class OrigenExistente
    {
        public long TransaccionId { get; set; }
        public DateTime? EliminadoEn { get; set; }
    }

    public static async Task<long> UpsertAutoAsync(
        DbConnection connection, DbTransaction? transaction,
        string tipo, string moduloOrigen, string referenciaOrigen,
        decimal monto, DateTime fecha, string? descripcion, string? referencia,
        Guid responsableId, string? responsableNombre)
    {
        if (responsableId == Guid.Empty)
        {
            throw new InvalidOperationException("Usuario no autenticado.");
        }

        var nombre = string.IsNullOrWhiteSpace(responsableNombre)
            ? await ResolverNombreResponsableAsync(connection, transaction, responsableId)
            : responsableNombre.Trim();

        var desc = string.IsNullOrWhiteSpace(descripcion)
            ? $"{moduloOrigen} #{referenciaOrigen}"
            : descripcion.Trim();
        var referenciaFinal = string.IsNullOrWhiteSpace(referencia) ? null : referencia.Trim();

        var existente = await connection.QueryFirstOrDefaultAsync<OrigenExistente>(@"
            SELECT transaccion_id AS TransaccionId, eliminado_en AS EliminadoEn
            FROM finanzas_transacciones
            WHERE modulo_origen = @ModuloOrigen
              AND referencia_origen = @ReferenciaOrigen
              AND tipo = @Tipo
            ORDER BY (eliminado_en IS NULL) DESC, transaccion_id DESC
            LIMIT 1",
            new { ModuloOrigen = moduloOrigen, ReferenciaOrigen = referenciaOrigen, Tipo = tipo },
            transaction);

        if (existente != null)
        {
            await connection.ExecuteAsync(@"
                UPDATE finanzas_transacciones SET
                    eliminado_en = NULL,
                    descripcion = @Descripcion,
                    monto = @Monto,
                    fecha = @Fecha,
                    referencia = @Referencia,
                    responsable_id = @ResponsableId,
                    responsable_nombre = @ResponsableNombre,
                    updated_at = CURRENT_TIMESTAMP
                WHERE transaccion_id = @Id",
                new
                {
                    Id = existente.TransaccionId,
                    Descripcion = desc,
                    Monto = monto,
                    Fecha = fecha.Date,
                    Referencia = referenciaFinal,
                    ResponsableId = responsableId,
                    ResponsableNombre = nombre
                }, transaction);

            return existente.TransaccionId;
        }

        return await connection.QuerySingleAsync<long>(@"
            INSERT INTO finanzas_transacciones
                (tipo, descripcion, monto, fecha, referencia, responsable_id, responsable_nombre, modulo_origen, referencia_origen, created_at, updated_at)
            VALUES
                (@Tipo, @Descripcion, @Monto, @Fecha, @Referencia, @ResponsableId, @ResponsableNombre, @ModuloOrigen, @ReferenciaOrigen, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            RETURNING transaccion_id;",
            new
            {
                Tipo = tipo,
                Descripcion = desc,
                Monto = monto,
                Fecha = fecha.Date,
                Referencia = referenciaFinal,
                ResponsableId = responsableId,
                ResponsableNombre = nombre,
                ModuloOrigen = moduloOrigen,
                ReferenciaOrigen = referenciaOrigen
            }, transaction);
    }

    private static async Task<string> ResolverNombreResponsableAsync(
        DbConnection connection, DbTransaction? transaction, Guid usuarioId)
    {
        var nombre = await connection.QueryFirstOrDefaultAsync<string?>(
            @"SELECT NULLIF(TRIM(CONCAT_WS(' ', p.primer_nombre, p.segundo_nombre, p.primer_apellido, p.segundo_apellido)), '')
              FROM usuarios u
              LEFT JOIN personal p ON p.personal_id = u.personal_id
              WHERE u.usuario_id = @UsuarioId",
            new { UsuarioId = usuarioId }, transaction);

        if (!string.IsNullOrWhiteSpace(nombre))
        {
            return nombre;
        }

        var username = await connection.QueryFirstOrDefaultAsync<string?>(
            "SELECT username FROM usuarios WHERE usuario_id = @UsuarioId",
            new { UsuarioId = usuarioId }, transaction);

        return string.IsNullOrWhiteSpace(username) ? "Usuario" : username;
    }
}
