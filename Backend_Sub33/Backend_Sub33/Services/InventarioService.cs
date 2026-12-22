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
using Backend_Sub33.DTOs.Inventario;

namespace Backend_Sub33.Services
{
    public class InventarioService : IInventarioService
    {
        private readonly AppDbContext _context;

        public InventarioService(AppDbContext context)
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

        private const string ItemSelect = @"
            SELECT i.item_id,
                   i.categoria_inv_id,
                   COALESCE(c.nombre, '') AS categoria_nombre,
                   i.proveedor_id,
                   p.nombre_empresa AS proveedor_nombre,
                   i.codigo_barras,
                   i.nombre,
                   COALESCE(i.stock_actual, 0) AS stock_actual,
                   COALESCE(i.stock_minimo, 0) AS stock_minimo,
                   COALESCE(i.unidad_medida, '') AS unidad_medida,
                   COALESCE(i.valor_unitario, 0) AS valor_unitario,
                   (COALESCE(i.stock_actual, 0) * COALESCE(i.valor_unitario, 0))::numeric(12,2) AS total,
                   COALESCE(i.estado, 'Activo') AS estado,
                   i.fecha_baja,
                   i.ubicacion,
                   COALESCE(i.es_central, false) AS es_central,
                    i.donacion_id,
                    i.vehiculo_id,
                    i.origen,
                   i.nombre_donante,
                   i.no_recibo,
                   COALESCE(i.subestacion, '33') AS subestacion,
                   COALESCE(i.origen_recepcion, 'Central') AS origen_recepcion,
                   COALESCE(i.created_at, LOCALTIMESTAMP) AS created_at
            FROM inventario_items i
            LEFT JOIN cat_categorias_inventario c ON c.categoria_inv_id = i.categoria_inv_id
            LEFT JOIN cat_proveedores p ON p.proveedor_id = i.proveedor_id";

        // ── Items ─────────────────────────────────────────────────────────────

        public async Task<ServiceResult<PaginatedResult<InventarioItemDto>>> GetItemsAsync(InventarioItemFiltrosDto filtros)
        {
            try
            {
                using var connection = AbrirConexion();

                var where = new List<string> { "1=1" };
                var parameters = new DynamicParameters();

                if (!string.IsNullOrWhiteSpace(filtros.Busqueda))
                {
                    where.Add("(i.nombre ILIKE @Busqueda OR i.codigo_barras ILIKE @Busqueda)");
                    parameters.Add("Busqueda", $"%{filtros.Busqueda}%");
                }

                if (filtros.CategoriaInvId.HasValue)
                {
                    where.Add("i.categoria_inv_id = @CategoriaInvId");
                    parameters.Add("CategoriaInvId", filtros.CategoriaInvId.Value);
                }

                if (string.Equals(filtros.StockStatus, "agotado", StringComparison.OrdinalIgnoreCase))
                {
                    where.Add("COALESCE(i.stock_actual, 0) <= 0");
                }
                else if (string.Equals(filtros.StockStatus, "bajo", StringComparison.OrdinalIgnoreCase))
                {
                    where.Add("COALESCE(i.stock_actual, 0) > 0 AND COALESCE(i.stock_actual, 0) <= COALESCE(i.stock_minimo, 0)");
                }

                if (!string.IsNullOrWhiteSpace(filtros.Estado))
                {
                    where.Add("COALESCE(i.estado, 'Activo') = @Estado");
                    parameters.Add("Estado", filtros.Estado);
                }

                if (!string.IsNullOrWhiteSpace(filtros.OrigenRecepcion))
                {
                    where.Add("COALESCE(i.origen_recepcion, 'Central') = @OrigenRecepcion");
                    parameters.Add("OrigenRecepcion", filtros.OrigenRecepcion);
                }

                if (filtros.Desde.HasValue)
                {
                    where.Add("i.created_at::date >= @Desde");
                    parameters.Add("Desde", filtros.Desde.Value.Date);
                }

                if (filtros.Hasta.HasValue)
                {
                    where.Add("i.created_at::date <= @Hasta");
                    parameters.Add("Hasta", filtros.Hasta.Value.Date);
                }

                var whereClause = string.Join(" AND ", where);

                var total = await connection.ExecuteScalarAsync<int>(
                    $"SELECT COUNT(*) FROM inventario_items i WHERE {whereClause}", parameters);

                var pagina = Math.Max(1, filtros.Pagina);
                var tamanio = Math.Clamp(filtros.TamanoPagina, 1, 100);
                var offset = (pagina - 1) * tamanio;

                var sql = $"{ItemSelect} WHERE {whereClause} ORDER BY i.item_id DESC LIMIT @Tamano OFFSET @Offset";
                parameters.Add("Tamano", tamanio);
                parameters.Add("Offset", offset);

                var items = (await connection.QueryAsync<InventarioItemDto>(sql, parameters)).ToList();

                var resultado = new PaginatedResult<InventarioItemDto>
                {
                    Pagina = pagina,
                    Tamanio = tamanio,
                    Total = total,
                    TotalPaginas = (int)Math.Ceiling(total / (double)tamanio),
                    Items = items
                };

                return ServiceResult<PaginatedResult<InventarioItemDto>>.Success(resultado);
            }
            catch (Exception ex)
            {
                return ServiceResult<PaginatedResult<InventarioItemDto>>.Internal($"Error al obtener items: {ex.Message}");
            }
        }

        public async Task<ServiceResult<InventarioItemDto>> GetItemByIdAsync(int id)
        {
            try
            {
                using var connection = AbrirConexion();
                var item = await connection.QueryFirstOrDefaultAsync<InventarioItemDto>(
                    $"{ItemSelect} WHERE i.item_id = @Id", new { Id = id });

                if (item == null)
                {
                    return ServiceResult<InventarioItemDto>.NotFound("Item no encontrado.");
                }

                return ServiceResult<InventarioItemDto>.Success(item);
            }
            catch (Exception ex)
            {
                return ServiceResult<InventarioItemDto>.Internal($"Error al obtener item: {ex.Message}");
            }
        }

        // Devuelve el nombre del activo que ya usa el código (Inventario o Adquisiciones)
        // para bloquear códigos de barras duplicados, o null si está libre.
        private static async Task<string?> BuscarCodigoDuplicadoAsync(
            System.Data.Common.DbConnection connection, string? codigo, int itemIdExcluir)
        {
            if (string.IsNullOrWhiteSpace(codigo)) return null;

            const string sql = @"
                SELECT nombre FROM (
                    SELECT nombre FROM inventario_items
                    WHERE codigo_barras IS NOT NULL
                      AND LOWER(TRIM(codigo_barras)) = LOWER(TRIM(@Codigo))
                      AND COALESCE(estado, 'Activo') <> 'Baja'
                      AND item_id <> @Id
                    UNION ALL
                    SELECT COALESCE(NULLIF(TRIM(descripcion), ''), 'adquisición') AS nombre
                    FROM donaciones
                    WHERE eliminado_en IS NULL
                      AND (
                            LOWER(TRIM(COALESCE(codigo_barras, ''))) = LOWER(TRIM(@Codigo))
                         OR LOWER(TRIM(no_recibo)) = LOWER(TRIM(@Codigo))
                      )
                ) t
                LIMIT 1";
            return await connection.QueryFirstOrDefaultAsync<string?>(
                sql, new { Codigo = codigo.Trim(), Id = itemIdExcluir });
        }

        public async Task<ServiceResult<InventarioItemDto>> CreateItemAsync(InventarioItemCreateDto dto)
        {
            try
            {
                var nombre = dto.Nombre?.Trim();
                if (string.IsNullOrWhiteSpace(nombre))
                {
                    return ServiceResult<InventarioItemDto>.BadRequest("El nombre es obligatorio.");
                }

                using var connection = AbrirConexion();

                // Si no se selecciona categoria, se deja NULL (no se asigna ninguna por defecto).
                int? categoriaInvId = dto.CategoriaInvId > 0 ? dto.CategoriaInvId : null;

                if (categoriaInvId.HasValue)
                {
                    var categoriaExiste = await connection.ExecuteScalarAsync<bool>(
                        "SELECT EXISTS(SELECT 1 FROM cat_categorias_inventario WHERE categoria_inv_id = @Id)",
                        new { Id = categoriaInvId.Value });
                    if (!categoriaExiste)
                    {
                        return ServiceResult<InventarioItemDto>.BadRequest("La categoría seleccionada no existe.");
                    }
                }

                if (dto.StockActual < 0 || dto.StockMinimo < 0)
                {
                    return ServiceResult<InventarioItemDto>.BadRequest("El stock no puede ser negativo.");
                }

                var codigoDuplicado = await BuscarCodigoDuplicadoAsync(connection, dto.CodigoBarras, 0);
                if (!string.IsNullOrWhiteSpace(codigoDuplicado))
                {
                    return ServiceResult<InventarioItemDto>.Conflict(
                        $"Este código de barras ya está registrado en el activo '{codigoDuplicado}'. No se permiten códigos duplicados.");
                }

                var itemId = await connection.QuerySingleAsync<int>(@"
                    INSERT INTO inventario_items (categoria_inv_id, proveedor_id, codigo_barras, nombre, stock_actual, stock_minimo, unidad_medida, valor_unitario, estado, ubicacion, es_central, donacion_id, origen, nombre_donante, no_recibo, subestacion, origen_recepcion, created_at)
                    VALUES (@CategoriaInvId, @ProveedorId, @CodigoBarras, @Nombre, @StockActual, @StockMinimo, @UnidadMedida, @ValorUnitario, @Estado, @Ubicacion, @EsCentral, @DonacionId, @Origen, @NombreDonante, @NoRecibo, @Subestacion, @OrigenRecepcion, CURRENT_TIMESTAMP)
                    RETURNING item_id;",
                    new
                    {
                        CategoriaInvId = categoriaInvId,
                        ProveedorId = dto.ProveedorId,
                        CodigoBarras = string.IsNullOrWhiteSpace(dto.CodigoBarras) ? null : dto.CodigoBarras.Trim(),
                        Nombre = nombre,
                        StockActual = dto.StockActual,
                        StockMinimo = dto.StockMinimo,
                        UnidadMedida = string.IsNullOrWhiteSpace(dto.UnidadMedida) ? null : dto.UnidadMedida.Trim(),
                        ValorUnitario = dto.ValorUnitario,
                        Estado = string.Equals(dto.Estado, "Baja", StringComparison.OrdinalIgnoreCase) ? "Baja" : "Activo",
                        Ubicacion = string.IsNullOrWhiteSpace(dto.Ubicacion) ? null : dto.Ubicacion.Trim(),
                        EsCentral = dto.EsCentral,
                        DonacionId = dto.DonacionId,
                        Origen = string.IsNullOrWhiteSpace(dto.Origen) ? "Compra Propia" : dto.Origen,
                        NombreDonante = dto.NombreDonante,
                        NoRecibo = dto.NoRecibo,
                        Subestacion = string.IsNullOrWhiteSpace(dto.Subestacion) ? "33" : dto.Subestacion.Trim(),
                        OrigenRecepcion = string.IsNullOrWhiteSpace(dto.OrigenRecepcion) ? "Central" : dto.OrigenRecepcion.Trim()
                    });

                if (dto.StockActual > 0)
                {
                    var tipoEntrada = await connection.QueryFirstOrDefaultAsync<int?>(
                        "SELECT tipo_mov_id FROM cat_tipos_movimiento WHERE codigo = 'ENTRADA' LIMIT 1");
                    if (tipoEntrada.HasValue)
                    {
                        await connection.ExecuteAsync(@"
                            INSERT INTO inventario_movimientos (item_id, tipo_mov_id, cantidad, motivo, fecha_hora)
                            VALUES (@ItemId, @TipoMovId, @Cantidad, @Motivo, CURRENT_TIMESTAMP);",
                            new
                            {
                                ItemId = itemId,
                                TipoMovId = tipoEntrada.Value,
                                Cantidad = dto.StockActual,
                                Motivo = "Stock inicial"
                            });
                    }
                }

                var creado = await connection.QueryFirstOrDefaultAsync<InventarioItemDto>(
                    $"{ItemSelect} WHERE i.item_id = @Id", new { Id = itemId });

                return ServiceResult<InventarioItemDto>.Success(creado!);
            }
            catch (Exception ex)
            {
                return ServiceResult<InventarioItemDto>.Internal($"Error al crear item: {ex.Message}");
            }
        }

        public async Task<ServiceResult<InventarioItemDto>> UpdateItemAsync(int id, InventarioItemUpdateDto dto)
        {
            try
            {
                var nombre = dto.Nombre?.Trim();
                if (string.IsNullOrWhiteSpace(nombre))
                {
                    return ServiceResult<InventarioItemDto>.BadRequest("El nombre es obligatorio.");
                }

                using var connection = AbrirConexion();

                var existe = await connection.ExecuteScalarAsync<int>(
                    "SELECT COUNT(*) FROM inventario_items WHERE item_id = @Id", new { Id = id });
                if (existe == 0)
                {
                    return ServiceResult<InventarioItemDto>.NotFound("Item no encontrado.");
                }

                if (dto.StockMinimo < 0)
                {
                    return ServiceResult<InventarioItemDto>.BadRequest("El stock mínimo no puede ser negativo.");
                }

                var codigoDuplicado = await BuscarCodigoDuplicadoAsync(connection, dto.CodigoBarras, id);
                if (!string.IsNullOrWhiteSpace(codigoDuplicado))
                {
                    return ServiceResult<InventarioItemDto>.Conflict(
                        $"Este código de barras ya está registrado en el activo '{codigoDuplicado}'. No se permiten códigos duplicados.");
                }

                await connection.ExecuteAsync(@"
                    UPDATE inventario_items SET
                        categoria_inv_id = @CategoriaInvId,
                        proveedor_id = @ProveedorId,
                        codigo_barras = @CodigoBarras,
                        nombre = @Nombre,
                        stock_minimo = @StockMinimo,
                        unidad_medida = @UnidadMedida,
                        valor_unitario = @ValorUnitario,
                        estado = @Estado,
                        fecha_baja = CASE WHEN @Estado = 'Activo' THEN NULL ELSE fecha_baja END,
                        ubicacion = @Ubicacion,
                        es_central = @EsCentral,
                        donacion_id = @DonacionId,
                        origen = @Origen,
                        nombre_donante = @NombreDonante,
                        no_recibo = @NoRecibo,
                        subestacion = @Subestacion,
                        origen_recepcion = @OrigenRecepcion
                    WHERE item_id = @Id",
                    new
                    {
                        Id = id,
                        CategoriaInvId = dto.CategoriaInvId,
                        ProveedorId = dto.ProveedorId,
                        CodigoBarras = string.IsNullOrWhiteSpace(dto.CodigoBarras) ? null : dto.CodigoBarras.Trim(),
                        Nombre = nombre,
                        StockMinimo = dto.StockMinimo,
                        UnidadMedida = string.IsNullOrWhiteSpace(dto.UnidadMedida) ? null : dto.UnidadMedida.Trim(),
                        ValorUnitario = dto.ValorUnitario,
                        Estado = string.Equals(dto.Estado, "Baja", StringComparison.OrdinalIgnoreCase) ? "Baja" : "Activo",
                        Ubicacion = string.IsNullOrWhiteSpace(dto.Ubicacion) ? null : dto.Ubicacion.Trim(),
                        EsCentral = dto.EsCentral,
                        DonacionId = dto.DonacionId,
                        Origen = string.IsNullOrWhiteSpace(dto.Origen) ? "Compra Propia" : dto.Origen,
                        NombreDonante = dto.NombreDonante,
                        NoRecibo = dto.NoRecibo,
                        Subestacion = string.IsNullOrWhiteSpace(dto.Subestacion) ? "33" : dto.Subestacion.Trim(),
                        OrigenRecepcion = string.IsNullOrWhiteSpace(dto.OrigenRecepcion) ? "Central" : dto.OrigenRecepcion.Trim()
                    });

                var actualizado = await connection.QueryFirstOrDefaultAsync<InventarioItemDto>(
                    $"{ItemSelect} WHERE i.item_id = @Id", new { Id = id });

                return ServiceResult<InventarioItemDto>.Success(actualizado!);
            }
            catch (Exception ex)
            {
                return ServiceResult<InventarioItemDto>.Internal($"Error al actualizar item: {ex.Message}");
            }
        }

        public async Task<ServiceResult> DarDeBajaAsync(int id, Guid? responsableId)
        {
            using var connection = AbrirConexion();
            using var transaction = connection.BeginTransaction();

            try
            {
                var item = await connection.QueryFirstOrDefaultAsync<(int StockActual, string Estado)>(
                    "SELECT stock_actual, COALESCE(estado, 'Activo') AS estado FROM inventario_items WHERE item_id = @Id",
                    new { Id = id }, transaction);

                if (item == default)
                {
                    return ServiceResult.NotFound("Item no encontrado.");
                }

                if (string.Equals(item.Estado, "Baja", StringComparison.OrdinalIgnoreCase))
                {
                    return ServiceResult.BadRequest("El item ya está dado de baja.");
                }

                var tipoBaja = await connection.QueryFirstOrDefaultAsync<int?>(
                    "SELECT tipo_mov_id FROM cat_tipos_movimiento WHERE codigo = 'BAJA' LIMIT 1", null, transaction);

                if (tipoBaja.HasValue && item.StockActual > 0)
                {
                    await connection.ExecuteAsync(@"
                        INSERT INTO inventario_movimientos (item_id, tipo_mov_id, cantidad, motivo, responsable_id, fecha_hora)
                        VALUES (@ItemId, @TipoMovId, @Cantidad, @Motivo, @ResponsableId, CURRENT_TIMESTAMP);",
                        new
                        {
                            ItemId = id,
                            TipoMovId = tipoBaja.Value,
                            Cantidad = -item.StockActual,
                            Motivo = "Baja de inventario",
                            ResponsableId = responsableId
                        }, transaction);
                }

                await connection.ExecuteAsync(@"
                    UPDATE inventario_items
                    SET estado = 'Baja', fecha_baja = CURRENT_DATE, stock_actual = 0
                    WHERE item_id = @Id",
                    new { Id = id }, transaction);

                transaction.Commit();
                return ServiceResult.Success();
            }
            catch (Exception ex)
            {
                try { transaction.Rollback(); } catch { }
                return ServiceResult.Internal($"Error al dar de baja el item: {ex.Message}");
            }
        }

        public async Task<ServiceResult> DeleteItemAsync(int id)
        {
            try
            {
                using var connection = AbrirConexion();

                var existe = await connection.ExecuteScalarAsync<int>(
                    "SELECT COUNT(*) FROM inventario_items WHERE item_id = @Id", new { Id = id });
                if (existe == 0)
                {
                    return ServiceResult.NotFound("Item no encontrado.");
                }

                var tieneMovimientos = await connection.ExecuteScalarAsync<int>(
                    "SELECT COUNT(*) FROM inventario_movimientos WHERE item_id = @Id", new { Id = id });
                if (tieneMovimientos > 0)
                {
                    return ServiceResult.Conflict("No se puede eliminar el item porque tiene movimientos registrados.");
                }

                await connection.ExecuteAsync(
                    "DELETE FROM equipo_unidades WHERE item_id = @Id", new { Id = id });
                await connection.ExecuteAsync(
                    "DELETE FROM servicio_insumos_utilizados WHERE item_id = @Id", new { Id = id });
                await connection.ExecuteAsync(
                    "DELETE FROM inventario_items WHERE item_id = @Id", new { Id = id });

                return ServiceResult.Success();
            }
            catch (Exception ex)
            {
                return ServiceResult.Internal($"Error al eliminar item: {ex.Message}");
            }
        }

        // ── Movimientos ───────────────────────────────────────────────────────

        public async Task<ServiceResult<PaginatedResult<InventarioMovimientoDto>>> GetMovimientosAsync(InventarioMovimientoFiltrosDto filtros)
        {
            try
            {
                using var connection = AbrirConexion();

                var where = new List<string> { "1=1" };
                var parameters = new DynamicParameters();

                if (filtros.ItemId.HasValue)
                {
                    where.Add("m.item_id = @ItemId");
                    parameters.Add("ItemId", filtros.ItemId.Value);
                }

                if (filtros.TipoMovId.HasValue)
                {
                    where.Add("m.tipo_mov_id = @TipoMovId");
                    parameters.Add("TipoMovId", filtros.TipoMovId.Value);
                }

                if (filtros.Desde.HasValue)
                {
                    where.Add("m.fecha_hora >= @Desde");
                    parameters.Add("Desde", filtros.Desde.Value);
                }

                if (filtros.Hasta.HasValue)
                {
                    where.Add("m.fecha_hora < @Hasta");
                    parameters.Add("Hasta", filtros.Hasta.Value.Date.AddDays(1));
                }

                var whereClause = string.Join(" AND ", where);

                var total = await connection.ExecuteScalarAsync<int>(
                    $"SELECT COUNT(*) FROM inventario_movimientos m WHERE {whereClause}", parameters);

                var pagina = Math.Max(1, filtros.Pagina);
                var tamanio = Math.Clamp(filtros.TamanoPagina, 1, 100);
                var offset = (pagina - 1) * tamanio;
                parameters.Add("Tamano", tamanio);
                parameters.Add("Offset", offset);

                var sql = $@"
                    SELECT m.movimiento_id,
                           m.item_id,
                           COALESCE(i.nombre, '') AS item_nombre,
                           m.tipo_mov_id,
                           COALESCE(t.descripcion, '') AS tipo_mov_nombre,
                           COALESCE(t.codigo, '') AS tipo_mov_codigo,
                           m.cantidad,
                           m.motivo,
                           m.responsable_id,
                           COALESCE(per.primer_nombre || ' ' || per.primer_apellido, '') AS responsable_nombre,
                           m.fecha_hora
                    FROM inventario_movimientos m
                    LEFT JOIN inventario_items i ON i.item_id = m.item_id
                    LEFT JOIN cat_tipos_movimiento t ON t.tipo_mov_id = m.tipo_mov_id
                    LEFT JOIN personal per ON per.personal_id = m.responsable_id
                    WHERE {whereClause}
                    ORDER BY m.movimiento_id DESC
                    LIMIT @Tamano OFFSET @Offset";

                var items = (await connection.QueryAsync<InventarioMovimientoDto>(sql, parameters)).ToList();

                var resultado = new PaginatedResult<InventarioMovimientoDto>
                {
                    Pagina = pagina,
                    Tamanio = tamanio,
                    Total = total,
                    TotalPaginas = (int)Math.Ceiling(total / (double)tamanio),
                    Items = items
                };

                return ServiceResult<PaginatedResult<InventarioMovimientoDto>>.Success(resultado);
            }
            catch (Exception ex)
            {
                return ServiceResult<PaginatedResult<InventarioMovimientoDto>>.Internal($"Error al obtener movimientos: {ex.Message}");
            }
        }

        public async Task<ServiceResult<List<TipoMovimientoInvDto>>> GetTiposMovimientoAsync(bool soloManuales)
        {
            try
            {
                using var connection = AbrirConexion();

                var sql = "SELECT tipo_mov_id AS id, codigo, descripcion FROM cat_tipos_movimiento";
                if (soloManuales)
                {
                    sql += " WHERE codigo NOT IN ('USO_SERVICIO', 'REVERSION_SERVICIO')";
                }
                sql += " ORDER BY tipo_mov_id";

                var tipos = (await connection.QueryAsync<TipoMovimientoInvDto>(sql)).ToList();
                return ServiceResult<List<TipoMovimientoInvDto>>.Success(tipos);
            }
            catch (Exception ex)
            {
                return ServiceResult<List<TipoMovimientoInvDto>>.Internal($"Error al obtener tipos de movimiento: {ex.Message}");
            }
        }

        public async Task<ServiceResult<InventarioMovimientoDto>> CreateMovimientoAsync(InventarioMovimientoCreateDto dto)
        {
            using var connection = AbrirConexion();
            using var transaction = connection.BeginTransaction();

            try
            {
                var tipo = await connection.QueryFirstOrDefaultAsync<(string Codigo, string Descripcion)>(
                    "SELECT codigo, descripcion FROM cat_tipos_movimiento WHERE tipo_mov_id = @Id",
                    new { Id = dto.TipoMovId }, transaction);

                if (tipo == default)
                {
                    return ServiceResult<InventarioMovimientoDto>.BadRequest("El tipo de movimiento no existe.");
                }

                if (!string.Equals(tipo.Codigo, "AJUSTE", StringComparison.OrdinalIgnoreCase))
                {
                    return ServiceResult<InventarioMovimientoDto>.BadRequest("Solo se permite registrar ajustes manuales de inventario.");
                }

                if (!dto.ResponsableId.HasValue)
                {
                    return ServiceResult<InventarioMovimientoDto>.BadRequest("El responsable es obligatorio.");
                }

                if (dto.Cantidad == 0)
                {
                    return ServiceResult<InventarioMovimientoDto>.BadRequest("El ajuste no puede ser cero.");
                }

                var item = await connection.QueryFirstOrDefaultAsync<(string Nombre, int StockActual)>(
                    "SELECT nombre, stock_actual FROM inventario_items WHERE item_id = @Id",
                    new { Id = dto.ItemId }, transaction);

                if (item == default)
                {
                    return ServiceResult<InventarioMovimientoDto>.NotFound("Item no encontrado.");
                }

                var nuevoStock = item.StockActual + dto.Cantidad;

                if (nuevoStock < 0)
                {
                    return ServiceResult<InventarioMovimientoDto>.BadRequest("El ajuste dejaría el stock en negativo.");
                }

                var movimientoId = await connection.QuerySingleAsync<int>(@"
                    INSERT INTO inventario_movimientos (item_id, tipo_mov_id, cantidad, motivo, responsable_id, fecha_hora)
                    VALUES (@ItemId, @TipoMovId, @Cantidad, @Motivo, @ResponsableId, CURRENT_TIMESTAMP)
                    RETURNING movimiento_id;",
                    new
                    {
                        ItemId = dto.ItemId,
                        TipoMovId = dto.TipoMovId,
                        Cantidad = dto.Cantidad,
                        Motivo = dto.Motivo ?? string.Empty,
                        ResponsableId = dto.ResponsableId
                    }, transaction);

                await connection.ExecuteAsync(
                    "UPDATE inventario_items SET stock_actual = @Stock WHERE item_id = @Id",
                    new { Id = dto.ItemId, Stock = nuevoStock }, transaction);

                transaction.Commit();

                return ServiceResult<InventarioMovimientoDto>.Success(new InventarioMovimientoDto
                {
                    MovimientoId = movimientoId,
                    ItemId = dto.ItemId,
                    ItemNombre = item.Nombre,
                    TipoMovId = dto.TipoMovId,
                    TipoMovNombre = tipo.Descripcion,
                    Cantidad = dto.Cantidad,
                    Motivo = dto.Motivo ?? string.Empty,
                    ResponsableId = dto.ResponsableId,
                    FechaHora = DateTime.Now
                });
            }
            catch (Exception ex)
            {
                try { transaction.Rollback(); } catch { }
                return ServiceResult<InventarioMovimientoDto>.Internal($"Error al registrar movimiento: {ex.Message}");
            }
        }

        // ── Equipo-Unidades ───────────────────────────────────────────────────

        public async Task<ServiceResult<List<EquipoUnidadDto>>> GetEquipoUnidadesAsync(int? unidadId)
        {
            try
            {
                using var connection = AbrirConexion();

                var where = "1=1";
                var parameters = new DynamicParameters();
                if (unidadId.HasValue)
                {
                    where = "e.unidad_id = @UnidadId";
                    parameters.Add("UnidadId", unidadId.Value);
                }

                var sql = $@"
                    SELECT e.unidad_id,
                           COALESCE(u.codigo_unidad, '') AS unidad_codigo,
                           e.item_id,
                           COALESCE(i.nombre, '') AS item_nombre,
                           e.cantidad_asignada,
                           COALESCE(i.stock_actual, 0) AS stock_actual,
                           COALESCE(i.unidad_medida, '') AS unidad_medida
                    FROM equipo_unidades e
                    LEFT JOIN cat_unidades u ON u.unidad_id = e.unidad_id
                    LEFT JOIN inventario_items i ON i.item_id = e.item_id
                    WHERE {where}
                    ORDER BY e.unidad_id, e.item_id";

                var items = (await connection.QueryAsync<EquipoUnidadDto>(sql, parameters)).ToList();
                return ServiceResult<List<EquipoUnidadDto>>.Success(items);
            }
            catch (Exception ex)
            {
                return ServiceResult<List<EquipoUnidadDto>>.Internal($"Error al obtener equipo por unidad: {ex.Message}");
            }
        }

        public async Task<ServiceResult> AsignarEquipoAsync(EquipoUnidadCreateDto dto)
        {
            try
            {
                if (dto.CantidadAsignada <= 0)
                {
                    return ServiceResult.BadRequest("La cantidad asignada debe ser mayor a 0.");
                }

                using var connection = AbrirConexion();

                var itemExiste = await connection.ExecuteScalarAsync<bool>(
                    "SELECT EXISTS(SELECT 1 FROM inventario_items WHERE item_id = @Id)", new { Id = dto.ItemId });
                if (!itemExiste)
                {
                    return ServiceResult.BadRequest("El item no existe.");
                }

                var unidadExiste = await connection.ExecuteScalarAsync<bool>(
                    "SELECT EXISTS(SELECT 1 FROM cat_unidades WHERE unidad_id = @Id)", new { Id = dto.UnidadId });
                if (!unidadExiste)
                {
                    return ServiceResult.BadRequest("La unidad no existe.");
                }

                await connection.ExecuteAsync(@"
                    INSERT INTO equipo_unidades (unidad_id, item_id, cantidad_asignada)
                    VALUES (@UnidadId, @ItemId, @CantidadAsignada)
                    ON CONFLICT (unidad_id, item_id) DO UPDATE SET cantidad_asignada = EXCLUDED.cantidad_asignada;",
                    new { UnidadId = dto.UnidadId, ItemId = dto.ItemId, CantidadAsignada = dto.CantidadAsignada });

                return ServiceResult.Success();
            }
            catch (Exception ex)
            {
                return ServiceResult.Internal($"Error al asignar equipo: {ex.Message}");
            }
        }

        // ── Servicio-Insumos ──────────────────────────────────────────────────

        public async Task<ServiceResult<List<ServicioInsumoUtilizadoDto>>> GetInsumosUtilizadosAsync(int? servicioId)
        {
            try
            {
                using var connection = AbrirConexion();

                var where = "1=1";
                var parameters = new DynamicParameters();
                if (servicioId.HasValue)
                {
                    where = "s.servicio_id = @ServicioId";
                    parameters.Add("ServicioId", servicioId.Value);
                }

                var sql = $@"
                    SELECT s.servicio_id,
                           COALESCE(es.numero_incidente, '') AS servicio_numero,
                           es.fecha,
                           es.paciente,
                           te.tipo AS tipo_emergencia_nombre,
                           s.item_id,
                           COALESCE(i.nombre, '') AS item_nombre,
                           COALESCE(i.unidad_medida, '') AS unidad_medida,
                           s.cantidad
                    FROM servicio_insumos_utilizados s
                    LEFT JOIN emergencias_servicios es ON es.servicio_id = s.servicio_id
                    LEFT JOIN cat_tipos_emergencia te ON te.tipo_emergencia_id = es.tipo_emergencia_id
                    LEFT JOIN inventario_items i ON i.item_id = s.item_id
                    WHERE {where}
                    ORDER BY es.fecha DESC NULLS LAST, s.servicio_id DESC, s.item_id";

                var items = (await connection.QueryAsync<ServicioInsumoUtilizadoDto>(sql, parameters)).ToList();
                return ServiceResult<List<ServicioInsumoUtilizadoDto>>.Success(items);
            }
            catch (Exception ex)
            {
                return ServiceResult<List<ServicioInsumoUtilizadoDto>>.Internal($"Error al obtener insumos utilizados: {ex.Message}");
            }
        }

        // ── Resumen ───────────────────────────────────────────────────────────

        public async Task<ServiceResult<InventarioResumenDto>> GetResumenAsync()
        {
            try
            {
                using var connection = AbrirConexion();

                var resumen = new InventarioResumenDto();

                var conteos = await connection.QueryFirstAsync<(int Total, int Agotados, int Bajo, decimal Valor)>(
                    @"SELECT COUNT(*)::int AS total,
                             COUNT(*) FILTER (WHERE stock_actual <= 0)::int AS agotados,
                             COUNT(*) FILTER (WHERE stock_actual > 0 AND stock_actual <= stock_minimo)::int AS bajo,
                             COALESCE(SUM(stock_actual * COALESCE(valor_unitario, 0)), 0)::numeric(12,2) AS valor
                      FROM inventario_items");
                resumen.TotalItems = conteos.Total;
                resumen.Agotados = conteos.Agotados;
                resumen.StockBajo = conteos.Bajo;
                resumen.ValorTotal = conteos.Valor;

                var movs = await connection.QueryFirstAsync<(int Total, int Hoy)>(
                    @"SELECT COUNT(*)::int AS total,
                             COUNT(*) FILTER (WHERE fecha_hora::date = CURRENT_DATE)::int AS hoy
                      FROM inventario_movimientos");
                resumen.TotalMovimientos = movs.Total;
                resumen.MovimientosHoy = movs.Hoy;

                var categorias = await connection.QueryAsync<InventarioResumenCategoriaDto>(
                    @"SELECT COALESCE(c.nombre, 'Sin categoría') AS categoria,
                             COUNT(i.item_id)::int AS items,
                             COALESCE(SUM(i.stock_actual), 0)::int AS stock_total,
                             COALESCE(SUM(i.stock_actual * COALESCE(i.valor_unitario, 0)), 0)::numeric(12,2) AS valor_total
                      FROM inventario_items i
                      LEFT JOIN cat_categorias_inventario c ON c.categoria_inv_id = i.categoria_inv_id
                      GROUP BY COALESCE(c.nombre, 'Sin categoría')
                      ORDER BY items DESC");
                resumen.Categorias = categorias.ToList();

                return ServiceResult<InventarioResumenDto>.Success(resumen);
            }
            catch (Exception ex)
            {
                return ServiceResult<InventarioResumenDto>.Internal($"Error al obtener resumen de inventario: {ex.Message}");
            }
        }

        public async Task<ServiceResult> RegistrarUsoInsumoAsync(ServicioInsumoUtilizadoCreateDto dto)
        {
            using var connection = AbrirConexion();
            using var transaction = connection.BeginTransaction();

            try
            {
                if (dto.Cantidad <= 0)
                {
                    return ServiceResult.BadRequest("La cantidad debe ser mayor a 0.");
                }

                var item = await connection.QueryFirstOrDefaultAsync<(string Nombre, int StockActual)>(
                    "SELECT nombre, stock_actual FROM inventario_items WHERE item_id = @Id",
                    new { Id = dto.ItemId }, transaction);

                if (item == default)
                {
                    return ServiceResult.NotFound("Item no encontrado.");
                }

                if (item.StockActual < dto.Cantidad)
                {
                    return ServiceResult.BadRequest("Stock insuficiente para registrar el uso del insumo.");
                }

                var tipoUso = await connection.QueryFirstOrDefaultAsync<int>(
                    "SELECT tipo_mov_id FROM cat_tipos_movimiento WHERE codigo = 'USO_SERVICIO'",
                    transaction: transaction);

                var servicioExiste = await connection.ExecuteScalarAsync<bool>(
                    "SELECT EXISTS(SELECT 1 FROM emergencias_servicios WHERE servicio_id = @Id)",
                    new { Id = dto.ServicioId }, transaction);
                if (!servicioExiste)
                {
                    return ServiceResult.BadRequest("El servicio de emergencia no existe.");
                }

                await connection.ExecuteAsync(@"
                    INSERT INTO servicio_insumos_utilizados (servicio_id, item_id, cantidad)
                    VALUES (@ServicioId, @ItemId, @Cantidad)
                    ON CONFLICT (servicio_id, item_id) DO UPDATE SET cantidad = servicio_insumos_utilizados.cantidad + EXCLUDED.cantidad;",
                    new { ServicioId = dto.ServicioId, ItemId = dto.ItemId, Cantidad = dto.Cantidad }, transaction);

                await connection.ExecuteAsync(
                    "UPDATE inventario_items SET stock_actual = stock_actual - @Cantidad WHERE item_id = @Id",
                    new { Id = dto.ItemId, Cantidad = dto.Cantidad }, transaction);

                if (tipoUso > 0)
                {
                    await connection.ExecuteAsync(@"
                        INSERT INTO inventario_movimientos (item_id, tipo_mov_id, cantidad, motivo, responsable_id, fecha_hora)
                        VALUES (@ItemId, @TipoMovId, @Cantidad, @Motivo, NULL, CURRENT_TIMESTAMP);",
                        new
                        {
                            ItemId = dto.ItemId,
                            TipoMovId = tipoUso,
                            Cantidad = dto.Cantidad,
                            Motivo = $"Uso en servicio {dto.ServicioId}"
                        }, transaction);
                }

                transaction.Commit();
                return ServiceResult.Success();
            }
            catch (Exception ex)
            {
                try { transaction.Rollback(); } catch { }
                return ServiceResult.Internal($"Error al registrar uso de insumo: {ex.Message}");
            }
        }
    }
}
