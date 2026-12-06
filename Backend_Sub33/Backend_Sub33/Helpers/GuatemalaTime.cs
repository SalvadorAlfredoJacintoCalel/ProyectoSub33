using System;

namespace Backend_Sub33.Helpers
{
    /// <summary>
    /// Hora oficial de Guatemala (America/Guatemala, UTC-6 sin horario de verano).
    /// Los servidores en EE. UU. (o UTC) desfasan ~1 hora o más respecto a Guatemala;
    /// usar estas propiedades evita que un evento registrado a las 23:00 en Guatemala
    /// se guarde con la fecha del día siguiente.
    /// </summary>
    public static class GuatemalaTime
    {
        public const string ZoneId = "America/Guatemala";

        private static readonly TimeZoneInfo Zone = ResolverZona();

        private static TimeZoneInfo ResolverZona()
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(ZoneId);
            }
            catch (TimeZoneNotFoundException) { }
            catch (InvalidTimeZoneException) { }

            // Fallback portable (Windows y Linux/DigitalOcean sin tzdata IANA).
            return TimeZoneInfo.CreateCustomTimeZone(
                "Guatemala",
                TimeSpan.FromHours(-6),
                "Guatemala (UTC-6)",
                "Guatemala");
        }

        /// <summary>Fecha y hora actual exacta en Guatemala.</summary>
        public static DateTime Now => TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Zone);

        /// <summary>Fecha actual exacta en Guatemala (sin desfase nocturno).</summary>
        public static DateTime Today => Now.Date;
    }
}
