using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Backend_Sub33.Attributes;
using Backend_Sub33.Data;
using Backend_Sub33.Helpers;
using Backend_Sub33.Services;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

// 1. Base de datos PostgreSQL
// Se fija la zona horaria de la sesión a America/Guatemala para que
// CURRENT_TIMESTAMP / CURRENT_DATE (y la lectura/escritura de fechas) reflejen
// la hora oficial de Guatemala, sin depender de la zona del servidor (EE. UU./UTC).
var connectionString = new NpgsqlConnectionStringBuilder(
    builder.Configuration.GetConnectionString("PostgreSQL"))
{
    Timezone = GuatemalaTime.ZoneId
}.ConnectionString;

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(connectionString));

// 1.1 Servicios de negocio (DI)
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, CurrentUser>();
builder.Services.AddScoped<IPersonalService, PersonalService>();
builder.Services.AddScoped<IRangoService, RangoService>();
builder.Services.AddScoped<IRolService, RolService>();
builder.Services.AddScoped<IEmergenciaService, EmergenciaService>();
builder.Services.AddScoped<IInventarioService, InventarioService>();
builder.Services.AddScoped<IDonacionService, DonacionService>();
builder.Services.AddScoped<IVehiculoService, VehiculoService>();
builder.Services.AddScoped<ICuponService, CuponService>();
builder.Services.AddScoped<IDonacionLibroService, DonacionLibroService>();
builder.Services.AddScoped<IFinanzasService, FinanzasService>();
builder.Services.AddScoped<IDashboardService, DashboardService>();
builder.Services.AddScoped<IEmailService, EmailService>();
builder.Services.AddScoped<INotificacionService, NotificacionService>();
builder.Services.AddScoped<ISolicitudEdicionService, SolicitudEdicionService>();
builder.Services.AddScoped<ActionLogFilter>();

// Dapper: mapear columnas snake_case (servicio_id) a propiedades PascalCase (ServicioId)
Dapper.DefaultTypeMap.MatchNamesWithUnderscores = true;

// 1.2 Manejo unificado de errores: no responder automáticamente 400 ante
//     ModelState inválido (los controllers devuelven ApiResponse estandarizado).
builder.Services.Configure<ApiBehaviorOptions>(options =>
{
    options.SuppressModelStateInvalidFilter = true;
});

// 2. Configurar Autenticación JWT
var jwtKey = builder.Configuration["Jwt:Key"]
    ?? throw new InvalidOperationException("Falta Jwt:Key en la configuración.");
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            ValidateIssuer = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidateAudience = true,
            ValidAudience = builder.Configuration["Jwt:Audience"],
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1)
        };
    });

// 3. Controladores y Swagger
builder.Services.AddControllers(options =>
{
    options.Filters.Add<ActionLogFilter>();
})
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        options.JsonSerializerOptions.ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles;
    });
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(x => x.CustomSchemaIds(type => type.FullName));

// 3. Política CORS (orígenes del frontend, con credenciales para cookies)
// Se permiten los orígenes configurados (appsettings/env) más los locales y el frontend desplegado.
var allowedOrigins = (builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? Array.Empty<string>())
    .Concat(new[]
    {
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://front-sub33.onrender.com"
    })
    .Distinct()
    .ToArray();
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowApp", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyMethod()
              .AllowAnyHeader()
              .AllowCredentials();
    });
});

// 4. Rate limiting: login (5/min) y recuperación de contraseña (5 por 5 min)
builder.Services.AddRateLimiter(options =>
{
    options.AddFixedWindowLimiter("LoginPolicy", opt =>
    {
        opt.PermitLimit = 5;
        opt.Window = TimeSpan.FromMinutes(1);
        opt.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
        opt.QueueLimit = 2;
    });

    options.AddFixedWindowLimiter("RecuperacionPolicy", opt =>
    {
        opt.PermitLimit = 5;
        opt.Window = TimeSpan.FromMinutes(5);
        opt.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
        opt.QueueLimit = 1;
    });
});

var app = builder.Build();

// Configuración de zona horaria PostgreSQL para evitar choques con TIMESTAMP WITH TIME ZONE
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);

// Asegura la tabla de actas administrativas (idempotente)
try
{
    using var actasConn = new NpgsqlConnection(connectionString);
    actasConn.Open();
    using var actasCmd = actasConn.CreateCommand();
    actasCmd.CommandText = @"
        CREATE TABLE IF NOT EXISTS personal_actas (
            id                 serial PRIMARY KEY,
            correlativo        varchar(40) NOT NULL UNIQUE,
            fecha              date NOT NULL,
            personal_id        uuid NULL,
            nombre_involucrado varchar(200) NOT NULL,
            cargo_grado        varchar(150) NULL,
            tipo_origen        varchar(40) NOT NULL,
            asignacion_tipo    varchar(30) NULL,
            asignacion_id      integer NULL,
            unidad_codigo      varchar(80) NULL,
            fecha_programada   date NULL,
            dias_atraso        integer NOT NULL DEFAULT 0,
            motivo_tardanza    text NULL,
            titulo_hecho       varchar(250) NOT NULL,
            descripcion        text NOT NULL,
            resolucion         text NULL,
            creado_por         varchar(150) NOT NULL,
            created_at         timestamptz NOT NULL DEFAULT NOW()
        );";
    actasCmd.ExecuteNonQuery();
}
catch (Exception ex)
{
    Console.WriteLine($"[personal_actas] No se pudo asegurar la tabla: {ex.Message}");
}

// Pipeline HTTP
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// Render termina TLS en su proxy: confiar en X-Forwarded-Proto/For.
// Desde .NET 8.0.17 el middleware ignora proxies no configurados, por eso
// se limpian las listas (la app solo es accesible a través del proxy).
var forwardedOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
};
forwardedOptions.KnownNetworks.Clear();
forwardedOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedOptions);

app.UseHttpsRedirection();

app.UseCors("AllowApp");

// Importante: Authentication SIEMPRE va antes de Authorization
app.UseAuthentication();
app.UseAuthorization();

app.UseRateLimiter();

app.MapControllers();

app.Run();