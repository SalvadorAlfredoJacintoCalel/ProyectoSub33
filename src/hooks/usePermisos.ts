import { useAuth } from "@/context/AuthContext";
import type { UserRole } from "@/constants/roles";

/**
 * Arquitectura 100% por usuario:
 * - Admin: acceso total.
 * - No Admin: sus permisos provienen EXCLUSIVAMENTE de `usuario_permisos`
 *   (los entrega el backend en `permisos`/`modulos`). No hay respaldo por rol.
 *   Si no tiene permisos asignados, no ve ningún módulo operativo.
 */

export interface PermisosPersonal {
  ver: boolean;
  crear: boolean;
  editar: boolean;
  cambiarEstado: boolean;
  accesoSistema: boolean;
  eliminar: boolean;
}

export interface PermisosInventario {
  ver: boolean;
  registrarUsoServicio: boolean;
  crear: boolean;
  editar: boolean;
  baja: boolean;
  eliminar: boolean;
  ajustes: boolean;
  asignarEquipo: boolean;
}

export interface PermisosVehiculos {
  ver: boolean;
  registrarCupones: boolean;
  crud: boolean;
  estadoOperativo: boolean;
  mantenimientos: boolean;
  imprimirMantenimiento: boolean;
  cupones: boolean;
  editarCupon: boolean;
  eliminarCupon: boolean;
  periodos: boolean;
  verCupones: boolean;
  imprimirCupones: boolean;
}

export interface PermisosDonaciones {
  ver: boolean;
  registrar: boolean;
  editar: boolean;
  cambiarEstado: boolean;
  eliminar: boolean;
  libro: boolean;
}

export interface PermisosEmergencias {
  ver: boolean;
  crear: boolean;
  editarPropia: (formuladoPorId: string | null | undefined) => boolean;
  cambiarEstadoPropia: (formuladoPorId: string | null | undefined) => boolean;
  editarAjena: boolean;
  cambiarEstadoAjena: boolean;
}

export interface PermisosSeguridad {
  ver: boolean;
  editar: boolean;
}

export interface PermisosFinanzas {
  ver: boolean;
  crear: boolean;
  editar: boolean;
  eliminar: boolean;
}

export interface PermisosReportes {
  ver: boolean;
  imprimir: boolean;
}

export function usePermisos() {
  const { role, user, modulos, permisos } = useAuth();

  const isAdmin = role === "admin";
  const isSecretario = role === "secretario";
  const isVoluntario = role === "voluntario";
  const currentUserId = user?.personalId ?? null;

  const tiene = (codigo: string): boolean => {
    if (isAdmin) return true;
    return permisos.includes(codigo);
  };

  const veModulo = (codigo: string): boolean => {
    if (isAdmin) return true;
    return modulos.includes(codigo);
  };

  // ── API estricta por módulo ────────────────────────────────────────────────
  // Si puedeVer(modulo) es false (y no es Admin), TODAS las acciones del
  // módulo devuelven false, aunque exista el permiso granular.
  const puedeVer = (modulo: string): boolean => {
    if (isAdmin) return true;
    // "Configuración" es el módulo histórico `seguridad`; se aceptan ambos códigos.
    if (modulo === "configuracion") return puedeVer("seguridad");
    if (modulo === "personal" || modulo === "seguridad") return veModulo(modulo);
    return veModulo(modulo) || tiene(`${modulo}.ver`);
  };

  const conModulo = (modulo: string, codigo: string): boolean => {
    if (isAdmin) return true;
    return puedeVer(modulo) && tiene(codigo);
  };

  const puedeCrear = (modulo: string): boolean => conModulo(modulo, `${modulo}.crear`);
  const puedeEditar = (modulo: string): boolean => conModulo(modulo, `${modulo}.editar`);
  const puedeEliminar = (modulo: string): boolean => conModulo(modulo, `${modulo}.eliminar`);
  const puedeImprimir = (modulo: string): boolean => conModulo(modulo, `${modulo}.imprimir`);

  const personal: PermisosPersonal = {
    ver: veModulo("personal"),
    crear: tiene("personal.crear"),
    editar: tiene("personal.editar"),
    cambiarEstado: tiene("personal.cambiar-estado"),
    accesoSistema: tiene("personal.acceso-sistema"),
    eliminar: tiene("personal.eliminar"),
  };

  const inventario: PermisosInventario = {
    ver: tiene("inventario.ver"),
    registrarUsoServicio: tiene("inventario.registrar-uso-servicio"),
    crear: tiene("inventario.crear"),
    editar: tiene("inventario.editar"),
    baja: tiene("inventario.baja"),
    eliminar: tiene("inventario.eliminar"),
    ajustes: tiene("inventario.ajuste"),
    asignarEquipo: tiene("inventario.equipo-asignar"),
  };

  const vehiculos: PermisosVehiculos = {
    ver: tiene("vehiculos.ver"),
    registrarCupones: tiene("vehiculos.registrar-cupones"),
    crud: tiene("vehiculos.crear") && tiene("vehiculos.editar"),
    estadoOperativo: tiene("vehiculos.estado-operativo"),
    mantenimientos: tiene("vehiculos.mantenimientos.crear"),
    imprimirMantenimiento: tiene("vehiculos.mantenimientos.imprimir"),
    cupones: tiene("vehiculos.cupones.crear"),
    editarCupon: tiene("vehiculos.cupones.editar"),
    eliminarCupon: tiene("vehiculos.cupones.eliminar"),
    periodos: tiene("vehiculos.cupones.periodos"),
    verCupones: tiene("vehiculos.cupones.ver"),
    imprimirCupones: tiene("vehiculos.cupones.imprimir"),
  };

  const donaciones: PermisosDonaciones = {
    ver: tiene("donaciones.ver"),
    registrar: tiene("donaciones.registrar"),
    editar: tiene("donaciones.editar"),
    cambiarEstado: tiene("donaciones.cambiar-estado"),
    eliminar: tiene("donaciones.eliminar"),
    libro: tiene("donaciones.libro.crear"),
  };

  const esPropia = (formuladoPorId: string | null | undefined): boolean =>
    !!currentUserId && !!formuladoPorId && currentUserId === formuladoPorId;

  const emergencias: PermisosEmergencias = {
    ver: tiene("emergencias.ver"),
    crear: tiene("emergencias.crear"),
    editarPropia: (formuladoPorId) =>
      isAdmin || (tiene("emergencias.editar") && esPropia(formuladoPorId)),
    cambiarEstadoPropia: (formuladoPorId) =>
      isAdmin || (tiene("emergencias.cambiar-estado") && esPropia(formuladoPorId)),
    editarAjena: isAdmin,
    cambiarEstadoAjena: isAdmin,
  };

  const seguridad: PermisosSeguridad = {
    ver: isAdmin || veModulo("seguridad") || tiene("seguridad.ver"),
    editar:
      isAdmin ||
      tiene("seguridad.parametros") ||
      tiene("seguridad.catalogos") ||
      tiene("seguridad.usuarios") ||
      tiene("seguridad.permisos") ||
      tiene("seguridad.roles"),
  };

  const finanzas: PermisosFinanzas = {
    ver: tiene("finanzas.ver"),
    crear: tiene("finanzas.crear"),
    editar: tiene("finanzas.editar"),
    eliminar: tiene("finanzas.eliminar"),
  };

  const reportes: PermisosReportes = {
    ver: tiene("reportes.ver"),
    imprimir: tiene("reportes.imprimir"),
  };

  return {
    isAdmin,
    isSecretario,
    isVoluntario,
    currentUserId,
    role: role as UserRole,
    tiene,
    veModulo,
    puedeVer,
    puedeCrear,
    puedeEditar,
    puedeEliminar,
    puedeImprimir,
    personal,
    inventario,
    vehiculos,
    donaciones,
    emergencias,
    seguridad,
    finanzas,
    reportes,
  };
}
