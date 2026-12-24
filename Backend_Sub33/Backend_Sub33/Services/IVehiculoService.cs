using Backend_Sub33.Common;
using Backend_Sub33.DTOs.Vehiculos;

namespace Backend_Sub33.Services;

public interface IVehiculoService
{
    Task<ServiceResult<VehiculoListResponseDto>> GetPaginadoAsync(VehiculoFiltrosDto filtros);
    Task<ServiceResult<VehiculoResumenDto>> GetResumenAsync();
    Task<ServiceResult<VehiculoDto>> GetByIdAsync(int id);
    Task<ServiceResult<VehiculoDto>> CreateAsync(VehiculoCreateDto dto);
    Task<ServiceResult<VehiculoDto>> UpdateAsync(int id, VehiculoUpdateDto dto);
    Task<ServiceResult<VehiculoDto>> ChangeEstadoAsync(int id, string estado);
    Task<ServiceResult<VehiculoDto>> ChangeEstadoOperativoAsync(int id, string estadoOperativo);
    Task<ServiceResult> DeleteAsync(int id);
    Task<ServiceResult<List<VehiculoMantenimientoDto>>> GetMantenimientosAsync(int vehiculoId, bool incluirEliminados = false);
    Task<ServiceResult> AsignarMantenimientoAsync(AsignarMantenimientoDto dto);
    Task<ServiceResult<AsignacionMantenimientoDto>> GetAsignacionAsync(int id);
    Task<ServiceResult> AceptarAsignacionAsync(int id);
    Task<ServiceResult<AsignacionMantenimientoDto>> ReenviarAsignacionAsync(int id);
    Task<ServiceResult> EliminarAsignacionAsync(int id);
    Task<ServiceResult<List<AsignacionMantenimientoDto>>> GetAsignacionesAsync();
    Task<ServiceResult<VehiculoMantenimientoDto>> CreateMantenimientoAsync(int vehiculoId, VehiculoMantenimientoCreateDto dto);
    Task<ServiceResult<VehiculoMantenimientoDto>> UpdateMantenimientoAsync(int id, VehiculoMantenimientoCreateDto dto);
    Task<ServiceResult<VehiculoDto>> FinalizarMantenimientoAsync(int id);
    Task<ServiceResult> DeleteMantenimientoAsync(int id);
    Task<ServiceResult> ReactivarMantenimientoAsync(int id);
    Task<List<AlertaMantenimientoDto>> GetAlertasMantenimientoAsync();
}
