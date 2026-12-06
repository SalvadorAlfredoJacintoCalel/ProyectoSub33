using System;

namespace Backend_Sub33.Exceptions
{
    /// <summary>
    /// Error de regla de negocio con un código estable para que el frontend
    /// pueda mostrar un mensaje claro y accionable al usuario.
    /// </summary>
    public class ReglaNegocioException : Exception
    {
        public string Codigo { get; }

        public ReglaNegocioException(string codigo, string mensaje) : base(mensaje)
        {
            Codigo = codigo;
        }
    }
}
