using System.ComponentModel.DataAnnotations;

namespace Backend_Sub33.DTOs.SolicitudesEdicion;

public class CrearSolicitudEdicionDto
{
    [Required(ErrorMessage = "El módulo es obligatorio.")]
    public string Modulo { get; set; } = string.Empty;

    [Required(ErrorMessage = "El registro es obligatorio.")]
    public int EntidadId { get; set; }

    [Required(ErrorMessage = "El motivo es obligatorio.")]
    public string Motivo { get; set; } = string.Empty;

    public string? SolicitanteNombre { get; set; }
}

public class ConsumirSolicitudEdicionDto
{
    public string Modulo { get; set; } = string.Empty;
    public int EntidadId { get; set; }
}

public class SolicitudEdicionDto
{
    public int SolicitudId { get; set; }
    public string Modulo { get; set; } = string.Empty;
    public int EntidadId { get; set; }
    public Guid? SolicitanteId { get; set; }
    public string? SolicitanteNombre { get; set; }
    public string Motivo { get; set; } = string.Empty;
    public string Estado { get; set; } = string.Empty;
    public Guid? AprobadaPorId { get; set; }
    public DateTime? AprobadaEn { get; set; }
    public DateTime? ExpiraEn { get; set; }
    public DateTime CreatedAt { get; set; }
}
