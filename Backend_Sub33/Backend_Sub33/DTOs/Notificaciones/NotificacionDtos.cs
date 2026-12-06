namespace Backend_Sub33.DTOs.Notificaciones;

public class NotificacionDto
{
    public int NotificacionId { get; set; }
    public string Tipo { get; set; } = string.Empty;
    public string Titulo { get; set; } = string.Empty;
    public string Mensaje { get; set; } = string.Empty;
    public string? Modulo { get; set; }
    public int? EntidadId { get; set; }
    public bool Leida { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class NotificacionesResumenDto
{
    public List<NotificacionDto> Items { get; set; } = new();
    public int NoLeidas { get; set; }
}
