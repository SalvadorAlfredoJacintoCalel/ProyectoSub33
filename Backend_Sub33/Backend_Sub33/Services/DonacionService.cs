using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Dapper;
using Npgsql;
using Backend_Sub33.Common;
using Backend_Sub33.Data;
using Backend_Sub33.DTOs.Donacion;
using Backend_Sub33.Helpers;

namespace Backend_Sub33.Services
{
    public class DonacionService : IDonacionService
    {
        private const string FinanzasModuloOrigen = "DONACIONES";
        private const string FinanzasTipoDonacion = "DONACION";

        private sealed class DonacionActual
        {
            public string Tipo { get; set; } = string.Empty;
            public string? OrigenRecepcion { get; set; }
            public string? MetodoPago { get; set; }
            public string? NoComprobante { get; set; }
            public string NoRecibo { get; set; } = string.Empty;
            public DateTime Fecha { get; set; }
        }

        private readonly AppDbContext _context;
        private readonly ICurrentUser _currentUser;

        public DonacionService(AppDbContext context, ICurrentUser currentUser)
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

        private const string DonacionSelect = @"
            SELECT donacion_id,
                   COALESCE(fecha, CURRENT_DATE) AS fecha,
                   no_recibo,
                   donante,
                   dpi_nit,
                   telefono,
                   tipo,
                   categoria,
                   descripcion,
                   COALESCE(monto, 0) AS monto,
                   estado,
                   metodo_pago,
                   no_comprobante,
                   COALESCE(subestacion, '33') AS subestacion,
                   COALESCE(origen_recepcion, 'Central') AS origen_recepcion,
                   eliminado_en,
                   created_at,
                   updated_at
            FROM donaciones";

        private static async Task<List<MaterialDonacionDto>> CargarMaterialesAsync(
            System.Data.Common.DbConnection connection, int donacionId, System.Data.Common.DbTransaction? transaction = null)
        {
            var sql = @"SELECT material_id,
                               donacion_id,
                               COALESCE(descripcion, '') AS descripcion,
                               COALESCE(cantidad, 0) AS cantidad,
                               COALESCE(valor_estimado, 0) AS valor_estimado,
                               COALESCE(categoria, '') AS categoria,
                               codigo_barras
                        FROM materiales_donacion WHERE donacion_id = @Id ORDER BY material_id";
            var items = await connection.QueryAsync<MaterialDonacionDto>(sql, new { Id = donacionId }, transaction);
            return items.ToList();
        }

        private static string MapearCategoria(string? categoria)
        {
            return categoria switch
            {
                "Insumos Médicos" => "Medicamentos",
                "Equipo/Herramientas" => "Rescate",
                _ => "Otros Insumos"
            };
        }

        private static string NormalizarTipoDonacion(string? tipo)
        {
            return string.Equals(tipo?.Trim(), "Monetaria", StringComparison.OrdinalIgnoreCase)
                ? "Monetaria"
                : "Material";
        }

        private static string NormalizarOrigenRecepcion(string? origen)
        {
            return string.Equals(origen?.Trim(), "Civil", StringComparison.OrdinalIgnoreCase)
                ? "Civil"
                : "Central";
        }

        private static string? NormalizarTextoOpcional(string? valor)
        {
            return string.IsNullOrWhiteSpace(valor) ? null : valor.Trim();
        }

        private static string DescripcionDonacion(string? descripcion, string noRecibo, string donante)
        {
            return string.IsNullOrWhiteSpace(descripcion)
                ? $"Donación {noRecibo} - {donante}"
                : descripcion.Trim();
        }

        private static Task<long> SincronizarFinanzasDonacionAsync(
            System.Data.Common.DbConnection connection, System.Data.Common.DbTransaction transaction,
            int donacionId, decimal monto, DateTime fecha, string descripcion, string noRecibo, Guid responsableId)
        {
            return FinanzasOrigenHelper.UpsertAutoAsync(
                connection,
                transaction,
                FinanzasTipoDonacion,
                FinanzasModuloOrigen,
                donacionId.ToString(),
                monto,
                fecha,
                descripcion,
                noRecibo,
                responsableId,
                string.Empty);
        }

        private static async Task<int?> ResolverCategoriaInvIdAsync(
            System.Data.Common.DbConnection connection, System.Data.Common.DbTransaction transaction, string? categoria)
        {
            var nombre = MapearCategoria(categoria);

            return await connection.QueryFirstOrDefaultAsync<int?>(
                "SELECT categoria_inv_id FROM cat_categorias_inventario WHERE nombre = @Nombre LIMIT 1",
                new { Nombre = nombre }, transaction);
        }

        private static async Task SincronizarInventarioAsync(
            System.Data.Common.DbConnection connection, System.Data.Common.DbTransaction transaction,
            int donacionId, string noRecibo, string donante, string? categoria,
            string? subestacion, string? origenRecepcion, IEnumerable<MaterialDonacionCreateDto> materiales)
        {
            var tipoEntrada = await connection.QueryFirstOrDefaultAsync<int?>(
                "SELECT tipo_mov_id FROM cat_tipos_movimiento WHERE codigo = 'ENTRADA' LIMIT 1",
                transaction: transaction);

            var esCentral = string.Equals(origenRecepcion, "Central", StringComparison.OrdinalIgnoreCase);
            var sub = string.IsNullOrWhiteSpace(subestacion) ? "33" : subestacion.Trim();
            var origenRec = esCentral ? "Central" : "Civil";

            foreach (var m in materiales)
            {
                if (string.IsNullOrWhiteSpace(m.Descripcion))
                {
                    continue;
                }

                var cat = string.IsNullOrWhiteSpace(m.Categoria) ? categoria : m.Categoria;
                if (cat == "Vehículos")
                {
                    continue; // FASE 2
                }

                var categoriaInvId = await ResolverCategoriaInvIdAsync(connection, transaction, cat);
                var codigo = string.IsNullOrWhiteSpace(m.CodigoBarras) ? null : m.CodigoBarras.Trim();
                var nombre = m.Descripcion.Trim();

                int? itemId;
                if (!string.IsNullOrWhiteSpace(codigo))
                {
                    itemId = await connection.QueryFirstOrDefaultAsync<int?>(
                        "SELECT item_id FROM inventario_items WHERE codigo_barras = @Codigo LIMIT 1",
                        new { Codigo = codigo }, transaction);
                }
                else
                {
                    itemId = await connection.QueryFirstOrDefaultAsync<int?>(
                        "SELECT item_id FROM inventario_items WHERE nombre = @Nombre ORDER BY item_id LIMIT 1",
                        new { Nombre = nombre }, transaction);
                }

                if (itemId.HasValue)
                {
                    await connection.ExecuteAsync(@"
                        UPDATE inventario_items SET
                            stock_actual = stock_actual + @Cantidad,
                            valor_unitario = @ValorUnitario,
                            origen = 'Donado',
                            donacion_id = @DonacionId,
                            nombre_donante = @Donante,
                            no_recibo = @NoRecibo,
                            es_central = @EsCentral,
                            subestacion = @Subestacion,
                            origen_recepcion = @OrigenRecepcion,
                            codigo_barras = COALESCE(codigo_barras, @Codigo)
                        WHERE item_id = @ItemId",
                        new
                        {
                            ItemId = itemId.Value,
                            Cantidad = m.Cantidad,
                            ValorUnitario = m.ValorEstimado,
                            DonacionId = donacionId,
                            Donante = donante,
                            NoRecibo = noRecibo,
                            EsCentral = esCentral,
                            Subestacion = sub,
                            OrigenRecepcion = origenRec,
                            Codigo = codigo
                        },
                        transaction);
                }
                else
                {
                    itemId = await connection.QuerySingleAsync<int>(@"
                        INSERT INTO inventario_items (categoria_inv_id, codigo_barras, nombre, stock_actual, stock_minimo, unidad_medida, valor_unitario, origen, donacion_id, nombre_donante, no_recibo, es_central, subestacion, origen_recepcion, created_at)
                        VALUES (@CategoriaInvId, @Codigo, @Nombre, @Cantidad, 0, 'Unidad', @ValorUnitario, 'Donado', @DonacionId, @Donante, @NoRecibo, @EsCentral, @Subestacion, @OrigenRecepcion, CURRENT_TIMESTAMP)
                        RETURNING item_id;",
                        new
                        {
                            CategoriaInvId = categoriaInvId,
                            Codigo = codigo,
                            Nombre = nombre,
                            Cantidad = m.Cantidad,
                            ValorUnitario = m.ValorEstimado,
                            DonacionId = donacionId,
                            Donante = donante,
                            NoRecibo = noRecibo,
                            EsCentral = esCentral,
                            Subestacion = sub,
                            OrigenRecepcion = origenRec
                        },
                        transaction);
                }

                if (tipoEntrada.HasValue)
                {
                    await connection.ExecuteAsync(@"
                        INSERT INTO inventario_movimientos (item_id, tipo_mov_id, cantidad, motivo, fecha_hora)
                        VALUES (@ItemId, @TipoMovId, @Cantidad, @Motivo, CURRENT_TIMESTAMP);",
                        new { ItemId = itemId.Value, TipoMovId = tipoEntrada.Value, Cantidad = m.Cantidad, Motivo = $"Donación {noRecibo}" },
                        transaction);
                }
            }
        }

        private static async Task RevertirInventarioAsync(
            System.Data.Common.DbConnection connection, System.Data.Common.DbTransaction transaction,
            int donacionId, string? noRecibo)
        {
            var materiales = await connection.QueryAsync(@"
                SELECT i.item_id, m.cantidad
                FROM materiales_donacion m
                JOIN inventario_items i ON i.donacion_id = m.donacion_id
                    AND (i.nombre = m.descripcion OR (m.codigo_barras IS NOT NULL AND i.codigo_barras = m.codigo_barras))
                WHERE m.donacion_id = @DonacionId",
                new { DonacionId = donacionId }, transaction);

            foreach (var m in materiales)
            {
                int itemId = (int)m.item_id;
                int cantidad = (int)m.cantidad;

                await connection.ExecuteAsync(@"
                    UPDATE inventario_items
                    SET stock_actual = GREATEST(stock_actual - @Cantidad, 0)
                    WHERE item_id = @ItemId",
                    new { ItemId = itemId, Cantidad = cantidad }, transaction);

                if (!string.IsNullOrWhiteSpace(noRecibo))
                {
                    await connection.ExecuteAsync(@"
                        DELETE FROM inventario_movimientos
                        WHERE ctid IN (
                            SELECT ctid FROM inventario_movimientos
                            WHERE item_id = @ItemId AND motivo = @Motivo
                            LIMIT 1
                        )",
                        new { ItemId = itemId, Motivo = $"Donación {noRecibo}" }, transaction);
                }
            }
        }

        // Devuelve el nombre del activo que ya usa el código (Inventario o Adquisiciones)
        // para bloquear códigos de barras duplicados, o null si está libre.
        private static async Task<string?> BuscarCodigoDuplicadoAsync(
            System.Data.Common.DbConnection connection, System.Data.Common.DbTransaction transaction,
            string? codigo, int donacionIdExcluir)
        {
            if (string.IsNullOrWhiteSpace(codigo)) return null;

            const string sql = @"
                SELECT nombre FROM (
                    SELECT i.nombre AS nombre
                    FROM inventario_items i
                    WHERE i.codigo_barras IS NOT NULL
                      AND LOWER(TRIM(i.codigo_barras)) = LOWER(TRIM(@Codigo))
                      AND COALESCE(i.estado, 'Activo') <> 'Baja'
                      AND (i.donacion_id IS NULL OR i.donacion_id <> @Id)
                    UNION ALL
                    SELECT COALESCE(NULLIF(TRIM(d.descripcion), ''), 'adquisición') AS nombre
                    FROM donaciones d
                    WHERE d.eliminado_en IS NULL
                      AND d.donacion_id <> @Id
                      AND (
                            LOWER(TRIM(COALESCE(d.codigo_barras, ''))) = LOWER(TRIM(@Codigo))
                         OR LOWER(TRIM(d.no_recibo)) = LOWER(TRIM(@Codigo))
                      )
                ) t
                LIMIT 1";

            return await connection.QueryFirstOrDefaultAsync<string?>(
                sql, new { Codigo = codigo.Trim(), Id = donacionIdExcluir }, transaction);
        }

        public async Task<ServiceResult<DonacionListResponseDto>> GetPaginadoAsync(DonacionFiltrosDto filtros)
        {
            try
            {
                using var connection = AbrirConexion();

                var where = new List<string> { "1=1" };
                var parameters = new DynamicParameters();

                if (!string.IsNullOrWhiteSpace(filtros.Busqueda))
                {
                    where.Add("(donante ILIKE @Busqueda OR no_recibo ILIKE @Busqueda OR descripcion ILIKE @Busqueda)");
                    parameters.Add("Busqueda", $"%{filtros.Busqueda}%");
                }

                if (!string.IsNullOrWhiteSpace(filtros.Tipo))
                {
                    where.Add("tipo = @Tipo");
                    parameters.Add("Tipo", filtros.Tipo);
                }

                if (!string.IsNullOrWhiteSpace(filtros.Categoria))
                {
                    where.Add("categoria = @Categoria");
                    parameters.Add("Categoria", filtros.Categoria);
                }

                if (!string.IsNullOrWhiteSpace(filtros.Estado))
                {
                    where.Add("estado = @Estado");
                    parameters.Add("Estado", filtros.Estado);
                }

                if (!string.IsNullOrWhiteSpace(filtros.Origen))
                {
                    where.Add("COALESCE(origen_recepcion, 'Central') = @Origen");
                    parameters.Add("Origen", filtros.Origen);
                }

                if (filtros.Desde.HasValue)
                {
                    where.Add("fecha::date >= @Desde");
                    parameters.Add("Desde", filtros.Desde.Value.Date);
                }

                if (filtros.Hasta.HasValue)
                {
                    where.Add("fecha::date <= @Hasta");
                    parameters.Add("Hasta", filtros.Hasta.Value.Date);
                }

                if (filtros.IncluirEliminados)
                {
                    where.Add("eliminado_en IS NOT NULL");
                }
                else
                {
                    where.Add("eliminado_en IS NULL");
                }

                var whereClause = string.Join(" AND ", where);

                var total = await connection.ExecuteScalarAsync<int>(
                    $"SELECT COUNT(*) FROM donaciones WHERE {whereClause}", parameters);

                var pagina = Math.Max(1, filtros.Pagina);
                var tamanio = Math.Clamp(filtros.TamanoPagina, 1, 100);
                var offset = (pagina - 1) * tamanio;

                var sql = $"{DonacionSelect} WHERE {whereClause} ORDER BY donacion_id DESC LIMIT @Tamano OFFSET @Offset";
                parameters.Add("Tamano", tamanio);
                parameters.Add("Offset", offset);

                var items = (await connection.QueryAsync<DonacionDto>(sql, parameters)).ToList();

                foreach (var d in items)
                {
                    d.Materiales = await CargarMaterialesAsync(connection, d.DonacionId);
                }

                var resultado = new DonacionListResponseDto
                {
                    Items = items,
                    TotalItems = total,
                    PaginaActual = pagina,
                    TamanoPagina = tamanio,
                    TotalPaginas = (int)Math.Ceiling(total / (double)tamanio)
                };

                return ServiceResult<DonacionListResponseDto>.Success(resultado);
            }
            catch (Exception ex)
            {
                return ServiceResult<DonacionListResponseDto>.Internal($"Error al obtener donaciones: {ex.Message}");
            }
        }

        public async Task<ServiceResult<DonacionDto>> GetByIdAsync(int id)
        {
            try
            {
                using var connection = AbrirConexion();
                var donacion = await connection.QueryFirstOrDefaultAsync<DonacionDto>(
                    $"{DonacionSelect} WHERE donacion_id = @Id", new { Id = id });

                if (donacion == null)
                {
                    return ServiceResult<DonacionDto>.NotFound("Donación no encontrada.");
                }

                donacion.Materiales = await CargarMaterialesAsync(connection, id);
                return ServiceResult<DonacionDto>.Success(donacion);
            }
            catch (Exception ex)
            {
                return ServiceResult<DonacionDto>.Internal($"Error al obtener donación: {ex.Message}");
            }
        }

        public async Task<ServiceResult<DonacionDto>> CreateAsync(DonacionCreateDto dto)
        {
            using var connection = AbrirConexion();
            using var transaction = connection.BeginTransaction();

            try
            {
                var donante = dto.Donante?.Trim();
                if (string.IsNullOrWhiteSpace(donante))
                {
                    return ServiceResult<DonacionDto>.BadRequest("El donante es obligatorio.");
                }

                var tipo = NormalizarTipoDonacion(dto.Tipo);
                var esMonetaria = tipo == "Monetaria";
                var subestacion = string.IsNullOrWhiteSpace(dto.Subestacion) ? "33" : dto.Subestacion.Trim();
                var origenSolicitado = NormalizarOrigenRecepcion(dto.OrigenRecepcion);

                if (esMonetaria && origenSolicitado != "Civil")
                {
                    return ServiceResult<DonacionDto>.BadRequest("Las donaciones monetarias deben registrarse con origen Civil.");
                }

                if (esMonetaria && dto.Monto <= 0)
                {
                    return ServiceResult<DonacionDto>.BadRequest("El monto de la donación debe ser mayor a cero.");
                }

                if (esMonetaria && _currentUser.UsuarioId == Guid.Empty)
                {
                    return ServiceResult<DonacionDto>.Forbidden("Usuario no autenticado.");
                }

                var origenRecepcion = esMonetaria ? "Civil" : origenSolicitado;
                var materiales = esMonetaria
                    ? new List<MaterialDonacionCreateDto>()
                    : dto.Materiales ?? new List<MaterialDonacionCreateDto>();

                var codigoCentral = origenRecepcion == "Central"
                    ? materiales.Select(m => m.CodigoBarras?.Trim()).FirstOrDefault(c => !string.IsNullOrWhiteSpace(c))
                    : null;

                if (origenRecepcion == "Central" && string.IsNullOrWhiteSpace(codigoCentral) && string.IsNullOrWhiteSpace(dto.NoRecibo))
                {
                    return ServiceResult<DonacionDto>.BadRequest("El código de barras es obligatorio para adquisiciones de Central.");
                }

                var noRecibo = origenRecepcion == "Central"
                    ? (string.IsNullOrWhiteSpace(dto.NoRecibo) ? codigoCentral! : dto.NoRecibo.Trim())
                    : (string.IsNullOrWhiteSpace(dto.NoRecibo) ? $"REC-{GuatemalaTime.Now:yyyy}-{GuatemalaTime.Now:MMddHHmm}" : dto.NoRecibo.Trim());

                if (origenRecepcion == "Central")
                {
                    var duplicado = await BuscarCodigoDuplicadoAsync(connection, transaction, codigoCentral, 0);
                    if (!string.IsNullOrWhiteSpace(duplicado))
                    {
                        return ServiceResult<DonacionDto>.Conflict(
                            $"Este código de barras ya está registrado en el activo '{duplicado}'. No se permiten códigos duplicados.");
                    }
                }

                var reciboDuplicado = await connection.ExecuteScalarAsync<bool>(
                    "SELECT EXISTS(SELECT 1 FROM donaciones WHERE no_recibo = @NoRecibo)",
                    new { NoRecibo = noRecibo }, transaction);
                if (reciboDuplicado)
                {
                    return ServiceResult<DonacionDto>.Conflict(origenRecepcion == "Central"
                        ? "Este código de barras ya está registrado en Adquisiciones. No se permiten códigos duplicados."
                        : "El número de recibo ya existe.");
                }

                var montoMateriales = materiales.Sum(m => (decimal)m.Cantidad * m.ValorEstimado);
                var montoTotal = esMonetaria || origenRecepcion == "Civil"
                    ? Math.Max(0, dto.Monto)
                    : montoMateriales;
                var fechaDonacion = (dto.Fecha ?? GuatemalaTime.Today).Date;

                var donacionId = await connection.QuerySingleAsync<int>(@"
                    INSERT INTO donaciones (fecha, no_recibo, codigo_barras, donante, dpi_nit, telefono, tipo, categoria, descripcion, monto, estado, metodo_pago, no_comprobante, subestacion, origen_recepcion, created_at, updated_at)
                    VALUES (COALESCE(@Fecha, CURRENT_DATE), @NoRecibo, @CodigoBarras, @Donante, @DpiNit, @Telefono, @Tipo, @Categoria, @Descripcion, @Monto, @Estado, @MetodoPago, @NoComprobante, @Subestacion, @OrigenRecepcion, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    RETURNING donacion_id;",
                    new
                    {
                        Fecha = dto.Fecha,
                        NoRecibo = noRecibo,
                        CodigoBarras = codigoCentral,
                        Donante = donante,
                        DpiNit = dto.DpiNit,
                        Telefono = dto.Telefono,
                        Tipo = tipo,
                        Categoria = dto.Categoria,
                        Descripcion = dto.Descripcion,
                        Monto = montoTotal,
                        Estado = string.IsNullOrWhiteSpace(dto.Estado) ? "Pendiente" : dto.Estado,
                        MetodoPago = esMonetaria ? NormalizarTextoOpcional(dto.MetodoPago) : null,
                        NoComprobante = esMonetaria ? NormalizarTextoOpcional(dto.NoComprobante) : null,
                        Subestacion = subestacion,
                        OrigenRecepcion = origenRecepcion
                    }, transaction);

                if (esMonetaria)
                {
                    await SincronizarFinanzasDonacionAsync(
                        connection, transaction, donacionId, montoTotal,
                        fechaDonacion,
                        DescripcionDonacion(dto.Descripcion, noRecibo, donante),
                        noRecibo,
                        _currentUser.UsuarioId);
                }
                else
                {
                    if (materiales.Any())
                    {
                        foreach (var m in materiales)
                        {
                            await connection.ExecuteAsync(@"
                                INSERT INTO materiales_donacion (donacion_id, descripcion, cantidad, valor_estimado, categoria, codigo_barras)
                                VALUES (@DonacionId, @Descripcion, @Cantidad, @ValorEstimado, @Categoria, @CodigoBarras);",
                                new
                                {
                                    DonacionId = donacionId,
                                    Descripcion = m.Descripcion,
                                    Cantidad = m.Cantidad,
                                    ValorEstimado = m.ValorEstimado,
                                    Categoria = m.Categoria ?? dto.Categoria,
                                    CodigoBarras = string.IsNullOrWhiteSpace(m.CodigoBarras) ? null : m.CodigoBarras.Trim()
                                },
                                transaction);
                        }

                        if (origenRecepcion == "Central")
                        {
                            await SincronizarInventarioAsync(connection, transaction, donacionId, noRecibo, donante, dto.Categoria, subestacion, origenRecepcion, materiales);
                        }
                    }

                    await DonacionLibroHelper.UpsertMovimientoDonacionAsync(
                        connection, transaction, donacionId,
                        fechaDonacion,
                        DescripcionDonacion(dto.Descripcion, noRecibo, donante),
                        montoTotal,
                        noRecibo);
                }

                transaction.Commit();

                return await GetByIdAsync(donacionId);
            }
            catch (Exception ex)
            {
                try { transaction.Rollback(); } catch { }
                return ServiceResult<DonacionDto>.Internal($"Error al registrar donación: {ex.Message}");
            }
        }

        public async Task<ServiceResult<DonacionDto>> UpdateAsync(int id, DonacionUpdateDto dto)
        {
            using var connection = AbrirConexion();
            using var transaction = connection.BeginTransaction();

            try
            {
                var actual = await connection.QueryFirstOrDefaultAsync<DonacionActual>(@"
                    SELECT COALESCE(tipo, 'Material') AS Tipo,
                           origen_recepcion AS OrigenRecepcion,
                           metodo_pago AS MetodoPago,
                           no_comprobante AS NoComprobante,
                           COALESCE(no_recibo, '') AS NoRecibo,
                           COALESCE(fecha, CURRENT_DATE) AS Fecha
                    FROM donaciones
                    WHERE donacion_id = @Id",
                    new { Id = id }, transaction);

                if (actual == null)
                {
                    return ServiceResult<DonacionDto>.NotFound("Donación no encontrada.");
                }

                var donante = dto.Donante?.Trim();
                if (string.IsNullOrWhiteSpace(donante))
                {
                    return ServiceResult<DonacionDto>.BadRequest("El donante es obligatorio.");
                }

                var tipoActual = NormalizarTipoDonacion(actual.Tipo);
                var esMonetaria = tipoActual == "Monetaria";
                var origenSolicitado = NormalizarOrigenRecepcion(dto.OrigenRecepcion);
                var origenDocumento = esMonetaria ? "Civil" : origenSolicitado;
                var subestacion = string.IsNullOrWhiteSpace(dto.Subestacion) ? "33" : dto.Subestacion.Trim();
                var fechaDonacion = (dto.Fecha ?? actual.Fecha).Date;
                var esLegacyMonetaria = false;

                if (esMonetaria)
                {
                    esLegacyMonetaria = await connection.ExecuteScalarAsync<bool>(
                        "SELECT EXISTS(SELECT 1 FROM donacion_movimientos WHERE donacion_id = @Id)",
                        new { Id = id }, transaction);

                    if (!esLegacyMonetaria && origenSolicitado != "Civil")
                    {
                        return ServiceResult<DonacionDto>.BadRequest("Las donaciones monetarias deben registrarse con origen Civil.");
                    }

                    if (dto.Monto <= 0)
                    {
                        return ServiceResult<DonacionDto>.BadRequest("El monto de la donación debe ser mayor a cero.");
                    }

                    if (!esLegacyMonetaria && _currentUser.UsuarioId == Guid.Empty)
                    {
                        return ServiceResult<DonacionDto>.Forbidden("Usuario no autenticado.");
                    }
                }

                string? origenRecepcionGuardar;
                if (esMonetaria)
                {
                    origenRecepcionGuardar = esLegacyMonetaria
                        ? (!string.IsNullOrWhiteSpace(actual.OrigenRecepcion)
                            ? actual.OrigenRecepcion!.Trim()
                            : (origenSolicitado == "Civil" ? "Civil" : null))
                        : "Civil";
                }
                else
                {
                    origenRecepcionGuardar = origenSolicitado;
                }

                var materiales = esMonetaria
                    ? new List<MaterialDonacionCreateDto>()
                    : dto.Materiales ?? new List<MaterialDonacionCreateDto>();

                var codigoCentral = origenDocumento == "Central"
                    ? materiales.Select(m => m.CodigoBarras?.Trim()).FirstOrDefault(c => !string.IsNullOrWhiteSpace(c))
                    : null;

                if (origenDocumento == "Central" && string.IsNullOrWhiteSpace(codigoCentral) && string.IsNullOrWhiteSpace(dto.NoRecibo))
                {
                    return ServiceResult<DonacionDto>.BadRequest("El código de barras es obligatorio para adquisiciones de Central.");
                }

                var noRecibo = origenDocumento == "Central"
                    ? (string.IsNullOrWhiteSpace(dto.NoRecibo) ? codigoCentral! : dto.NoRecibo.Trim())
                    : (string.IsNullOrWhiteSpace(dto.NoRecibo) ? $"REC-{GuatemalaTime.Now:yyyy}-{GuatemalaTime.Now:MMddHHmm}" : dto.NoRecibo.Trim());

                if (origenDocumento == "Central")
                {
                    var duplicado = await BuscarCodigoDuplicadoAsync(connection, transaction, codigoCentral, id);
                    if (!string.IsNullOrWhiteSpace(duplicado))
                    {
                        return ServiceResult<DonacionDto>.Conflict(
                            $"Este código de barras ya está registrado en el activo '{duplicado}'. No se permiten códigos duplicados.");
                    }
                }

                var reciboDuplicado = await connection.ExecuteScalarAsync<bool>(
                    "SELECT EXISTS(SELECT 1 FROM donaciones WHERE no_recibo = @NoRecibo AND donacion_id <> @Id)",
                    new { NoRecibo = noRecibo, Id = id }, transaction);
                if (reciboDuplicado)
                {
                    return ServiceResult<DonacionDto>.Conflict(origenDocumento == "Central"
                        ? "Este código de barras ya está registrado en Adquisiciones. No se permiten códigos duplicados."
                        : "El número de recibo ya existe.");
                }

                if (esMonetaria)
                {
                    var metodoPago = string.IsNullOrWhiteSpace(dto.MetodoPago)
                        ? actual.MetodoPago
                        : dto.MetodoPago.Trim();
                    var noComprobante = string.IsNullOrWhiteSpace(dto.NoComprobante)
                        ? actual.NoComprobante
                        : dto.NoComprobante.Trim();
                    var montoTotal = dto.Monto;
                    var descripcionFinal = DescripcionDonacion(dto.Descripcion, noRecibo, donante);

                    await connection.ExecuteAsync(@"
                        UPDATE donaciones SET
                            fecha = COALESCE(@Fecha, fecha),
                            no_recibo = @NoRecibo,
                            donante = @Donante,
                            dpi_nit = @DpiNit,
                            telefono = @Telefono,
                            categoria = @Categoria,
                            descripcion = @Descripcion,
                            monto = @Monto,
                            estado = @Estado,
                            metodo_pago = @MetodoPago,
                            no_comprobante = @NoComprobante,
                            subestacion = @Subestacion,
                            origen_recepcion = @OrigenRecepcion,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE donacion_id = @Id",
                        new
                        {
                            Id = id,
                            Fecha = dto.Fecha,
                            NoRecibo = noRecibo,
                            Donante = donante,
                            DpiNit = dto.DpiNit,
                            Telefono = dto.Telefono,
                            Categoria = dto.Categoria,
                            Descripcion = dto.Descripcion,
                            Monto = montoTotal,
                            Estado = string.IsNullOrWhiteSpace(dto.Estado) ? "Pendiente" : dto.Estado,
                            MetodoPago = metodoPago,
                            NoComprobante = noComprobante,
                            Subestacion = subestacion,
                            OrigenRecepcion = origenRecepcionGuardar
                        }, transaction);

                    if (esLegacyMonetaria)
                    {
                        await DonacionLibroHelper.UpsertMovimientoDonacionAsync(
                            connection, transaction, id,
                            fechaDonacion,
                            descripcionFinal,
                            montoTotal,
                            noRecibo);
                    }
                    else
                    {
                        await SincronizarFinanzasDonacionAsync(
                            connection, transaction, id,
                            montoTotal,
                            fechaDonacion,
                            descripcionFinal,
                            noRecibo,
                            _currentUser.UsuarioId);
                    }

                    transaction.Commit();
                    return await GetByIdAsync(id);
                }

                await RevertirInventarioAsync(connection, transaction, id, actual.NoRecibo);

                var montoMateriales = materiales.Sum(m => (decimal)m.Cantidad * m.ValorEstimado);
                var montoMaterial = origenRecepcionGuardar == "Civil"
                    ? Math.Max(0, dto.Monto)
                    : montoMateriales;

                await connection.ExecuteAsync(@"
                    UPDATE donaciones SET
                        fecha = COALESCE(@Fecha, fecha),
                        no_recibo = @NoRecibo,
                        codigo_barras = @CodigoBarras,
                        donante = @Donante,
                        dpi_nit = @DpiNit,
                        telefono = @Telefono,
                        categoria = @Categoria,
                        descripcion = @Descripcion,
                        monto = @Monto,
                        estado = @Estado,
                        subestacion = @Subestacion,
                        origen_recepcion = @OrigenRecepcion,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE donacion_id = @Id",
                    new
                    {
                        Id = id,
                        Fecha = dto.Fecha,
                        NoRecibo = noRecibo,
                        CodigoBarras = codigoCentral,
                        Donante = donante,
                        DpiNit = dto.DpiNit,
                        Telefono = dto.Telefono,
                        Categoria = dto.Categoria,
                        Descripcion = dto.Descripcion,
                        Monto = montoMaterial,
                        Estado = string.IsNullOrWhiteSpace(dto.Estado) ? "Pendiente" : dto.Estado,
                        Subestacion = subestacion,
                        OrigenRecepcion = origenRecepcionGuardar
                    }, transaction);

                await connection.ExecuteAsync(
                    "DELETE FROM materiales_donacion WHERE donacion_id = @Id", new { Id = id }, transaction);

                if (materiales.Any())
                {
                    foreach (var m in materiales)
                    {
                        await connection.ExecuteAsync(@"
                            INSERT INTO materiales_donacion (donacion_id, descripcion, cantidad, valor_estimado, categoria, codigo_barras)
                            VALUES (@DonacionId, @Descripcion, @Cantidad, @ValorEstimado, @Categoria, @CodigoBarras);",
                            new
                            {
                                DonacionId = id,
                                Descripcion = m.Descripcion,
                                Cantidad = m.Cantidad,
                                ValorEstimado = m.ValorEstimado,
                                Categoria = m.Categoria ?? dto.Categoria,
                                CodigoBarras = string.IsNullOrWhiteSpace(m.CodigoBarras) ? null : m.CodigoBarras.Trim()
                            },
                            transaction);
                    }

                    if (origenRecepcionGuardar == "Central")
                    {
                        await SincronizarInventarioAsync(connection, transaction, id, noRecibo, donante, dto.Categoria, subestacion, origenRecepcionGuardar, materiales);
                    }
                }

                await DonacionLibroHelper.UpsertMovimientoDonacionAsync(
                    connection, transaction, id,
                    fechaDonacion,
                    DescripcionDonacion(dto.Descripcion, noRecibo, donante),
                    montoMaterial,
                    noRecibo);

                transaction.Commit();

                return await GetByIdAsync(id);
            }
            catch (Exception ex)
            {
                try { transaction.Rollback(); } catch { }
                return ServiceResult<DonacionDto>.Internal($"Error al actualizar donación: {ex.Message}");
            }
        }

        public async Task<ServiceResult> ChangeEstadoAsync(int id, string estado)
        {
            try
            {
                using var connection = AbrirConexion();

                var existe = await connection.ExecuteScalarAsync<int>(
                    "SELECT COUNT(*) FROM donaciones WHERE donacion_id = @Id", new { Id = id });
                if (existe == 0)
                {
                    return ServiceResult.NotFound("Donación no encontrada.");
                }

                await connection.ExecuteAsync(
                    "UPDATE donaciones SET estado = @Estado, updated_at = CURRENT_TIMESTAMP WHERE donacion_id = @Id",
                    new { Id = id, Estado = estado });

                return ServiceResult.Success();
            }
            catch (Exception ex)
            {
                return ServiceResult.Internal($"Error al cambiar estado: {ex.Message}");
            }
        }

        public async Task<ServiceResult> DeleteAsync(int id)
        {
            using var connection = AbrirConexion();
            using var transaction = connection.BeginTransaction();

            try
            {
                var tipo = await connection.QueryFirstOrDefaultAsync<string?>(
                    "SELECT tipo FROM donaciones WHERE donacion_id = @Id", new { Id = id }, transaction);
                if (tipo == null)
                {
                    return ServiceResult.NotFound("Donación no encontrada.");
                }

                await connection.ExecuteAsync(
                    "UPDATE donaciones SET eliminado_en = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE donacion_id = @Id",
                    new { Id = id }, transaction);

                if (NormalizarTipoDonacion(tipo) == "Monetaria")
                {
                    await connection.ExecuteAsync(@"
                        UPDATE finanzas_transacciones
                        SET eliminado_en = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                        WHERE modulo_origen = @ModuloOrigen
                          AND referencia_origen = @ReferenciaOrigen
                          AND tipo = @Tipo
                          AND eliminado_en IS NULL",
                        new
                        {
                            ModuloOrigen = FinanzasModuloOrigen,
                            ReferenciaOrigen = id.ToString(),
                            Tipo = FinanzasTipoDonacion
                        }, transaction);
                }

                transaction.Commit();
                return ServiceResult.Success();
            }
            catch (Exception ex)
            {
                try { transaction.Rollback(); } catch { }
                return ServiceResult.Internal($"Error al eliminar donación: {ex.Message}");
            }
        }

        public async Task<ServiceResult> ReactivarAsync(int id)
        {
            using var connection = AbrirConexion();
            using var transaction = connection.BeginTransaction();

            try
            {
                var tipo = await connection.QueryFirstOrDefaultAsync<string?>(
                    "SELECT tipo FROM donaciones WHERE donacion_id = @Id AND eliminado_en IS NOT NULL",
                    new { Id = id }, transaction);
                if (tipo == null)
                {
                    return ServiceResult.NotFound("Donación no encontrada o no está eliminada.");
                }

                await connection.ExecuteAsync(
                    "UPDATE donaciones SET eliminado_en = NULL, updated_at = CURRENT_TIMESTAMP WHERE donacion_id = @Id",
                    new { Id = id }, transaction);

                if (NormalizarTipoDonacion(tipo) == "Monetaria")
                {
                    await connection.ExecuteAsync(@"
                        UPDATE finanzas_transacciones
                        SET eliminado_en = NULL, updated_at = CURRENT_TIMESTAMP
                        WHERE transaccion_id = (
                            SELECT transaccion_id
                            FROM finanzas_transacciones
                            WHERE modulo_origen = @ModuloOrigen
                              AND referencia_origen = @ReferenciaOrigen
                              AND tipo = @Tipo
                              AND eliminado_en IS NOT NULL
                            ORDER BY transaccion_id DESC
                            LIMIT 1
                        )",
                        new
                        {
                            ModuloOrigen = FinanzasModuloOrigen,
                            ReferenciaOrigen = id.ToString(),
                            Tipo = FinanzasTipoDonacion
                        }, transaction);
                }

                transaction.Commit();
                return ServiceResult.Success();
            }
            catch (Exception ex)
            {
                try { transaction.Rollback(); } catch { }
                return ServiceResult.Internal($"Error al reactivar donación: {ex.Message}");
            }
        }
    }
}
