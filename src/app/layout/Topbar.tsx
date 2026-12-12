"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { motion } from "motion/react";
import { ImageWithFallback } from "@/app/components/figma/ImageWithFallback";
import { Shield, ChevronDown, Bell, Camera, UserCircle, LogOut, CheckCircle2, Menu } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ROLE_LABELS, ROLE_BADGE } from "@/constants/roles";
import type { UserRole } from "@/constants/roles";
import { notificacionesService } from "@/services/notificacionesService";
import { SolicitudesEdicionAdminModal } from "@/app/components/SolicitudesEdicionAdminModal";
import {
  fetchAlerts,
  dismissAlert,
  dismissAll,
  isDismissed,
  type AlertItem,
} from "@/services/notifications/alerts";
import { requestOpenDraft } from "@/services/drafts/draftOpenRequest";

interface TopbarProps {
  currentPageLabel: string;
  userName: string;
  initials: string;
  avatarUrl: string | null;
  role: UserRole;
  onRoleChange: (role: UserRole) => void;
  onProfileOpen: () => void;
  onLogoutOpen: () => void;
  setAvatarUrl: (url: string | null) => void;
  onMenuClick: () => void;
  isDrawerOpen?: boolean;
  isModalOpen?: boolean;
}

export function Topbar({
  currentPageLabel,
  userName,
  initials,
  avatarUrl,
  role,
  onRoleChange,
  onProfileOpen,
  onLogoutOpen,
  setAvatarUrl,
  onMenuClick,
  isDrawerOpen = false,
  isModalOpen = false,
}: TopbarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileDropOpen, setProfileDropOpen] = useState(false);
  const [roleDropOpen, setRoleDropOpen] = useState(false);
  const [solicitudesOpen, setSolicitudesOpen] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [solicitudesPendientes, setSolicitudesPendientes] = useState(0);
  const { user } = useAuth();

  const notifRef = useRef<HTMLDivElement>(null);
  const profileDRef = useRef<HTMLDivElement>(null);
  const roleDropRef = useRef<HTMLDivElement>(null);
  const avatarInput = useRef<HTMLInputElement>(null);

  const isHidden = isDrawerOpen || isModalOpen;
  const esAdministrador = role === "admin";

  const refreshAlerts = useCallback(async () => {
    try {
      const all = await fetchAlerts(user?.username ?? null, esAdministrador);
      setSolicitudesPendientes(all.filter((a) => a.kind === "solicitud-edicion").length);
      setAlerts(all.filter((a) => !isDismissed(user?.username ?? null, a.id, a.signature)));
    } catch {
      /* Silencioso: la campana no debe interrumpir al usuario. */
    }
  }, [user?.username, esAdministrador]);

  useEffect(() => {
    void refreshAlerts();
  }, [refreshAlerts]);

  useEffect(() => {
    if (!isHidden) void refreshAlerts();
  }, [notifOpen, isHidden, refreshAlerts]);

  useEffect(() => {
    if (isHidden) return;
    const timer = window.setInterval(() => { void refreshAlerts(); }, 15000);
    return () => window.clearInterval(timer);
  }, [isHidden, refreshAlerts]);

  async function handleMarcarTodas() {
    dismissAll(user?.username ?? null, alerts);
    setAlerts([]);
    try {
      await notificacionesService.marcarTodasLeidas();
    } catch {
      // Silencioso: la campana no debe interrumpir al usuario.
    }
  }

  function acceptAlert(a: AlertItem) {
    dismissAlert(user?.username ?? null, a.id, a.signature);
    setAlerts((prev) => prev.filter((x) => x.id !== a.id));
    setNotifOpen(false);
    if (a.kind === "solicitud-edicion") {
      setSolicitudesOpen(true);
      return;
    }
    if (a.module && a.key) requestOpenDraft(a.module, a.key);
  }

  function removeAlert(a: AlertItem) {
    dismissAlert(user?.username ?? null, a.id, a.signature);
    setAlerts((prev) => prev.filter((x) => x.id !== a.id));
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileDRef.current && !profileDRef.current.contains(e.target as Node)) setProfileDropOpen(false);
      if (roleDropRef.current && !roleDropRef.current.contains(e.target as Node)) setRoleDropOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function Avatar({ url, initials, size = 32, onClick }: { url?: string | null; initials: string; size?: number; onClick?: () => void }) {
    return (
      <button
        onClick={onClick}
        className="rounded-full overflow-hidden flex items-center justify-center font-bold text-white transition-transform hover:scale-105 shrink-0"
        style={{ width: size, height: size, background: "var(--grad-primary)", fontSize: size * 0.35 }}
      >
        {url ? <img src={url} alt="avatar" className="w-full h-full object-cover" /> : <span style={{ fontFamily: "Inter, sans-serif" }}>{initials}</span>}
      </button>
    );
  }

  return (
    <motion.header
      className="h-16 shrink-0 flex items-center px-4 sm:px-6 md:px-8 sticky top-0 z-[var(--z-topbar)]"
      style={{ background: "var(--bg-card)", borderBottom: "1px solid var(--divider)", boxShadow: "var(--shadow-sm)" }}
      animate={{ opacity: isHidden ? 0 : 1, y: isHidden ? "-100%" : 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
    >
      <button type="button" onClick={onMenuClick} aria-label="Abrir menú"
        className="md:hidden mr-2 flex items-center justify-center p-2 rounded-xl transition-colors"
        onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "var(--bg-hover)")}
        onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "")}>
        <Menu style={{ width: 19, height: 19, color: "var(--text-2)" }} />
      </button>

      <div className="flex-1 flex items-center gap-2 min-w-0">
        <span className="hidden sm:inline text-[12px] font-semibold truncate" style={{ fontFamily: "Inter, sans-serif", color: "var(--text-3)" }}>
          Subestación 33ª
        </span>
        <span className="hidden sm:inline" style={{ color: "var(--border)" }}>/</span>
        <span className="text-[12px] font-bold truncate" style={{ fontFamily: "Inter, sans-serif", color: "var(--text-1)" }}>
          {currentPageLabel}
        </span>
      </div>

      <div ref={roleDropRef} className="relative mr-3 hidden lg:block">
        <button
          onClick={() => setRoleDropOpen((o) => !o)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition-all"
          style={{ borderColor: "var(--border)", fontFamily: "Inter, sans-serif", color: "var(--text-2)", background: "var(--bg-card)" }}
        >
          <Shield style={{ width: 11, height: 11 }} />
          {ROLE_LABELS[role]}
          <ChevronDown style={{ width: 11, height: 11, color: "var(--text-3)" }} />
        </button>
        {roleDropOpen && (
          <div
            className="glass-strong absolute right-0 top-full mt-1.5 rounded-xl shadow-[var(--elevation-brand-3)] z-50 overflow-hidden animate-morph-enter"
            style={{ minWidth: 190 }}
          >
            <div className="px-4 py-2.5 border-b" style={{ borderColor: "var(--divider)" }}>
              <p className="text-[10px] font-bold uppercase tracking-widest" style={{ fontFamily: "Inter, sans-serif", color: "var(--text-3)" }}>
                Vista de Rol
              </p>
            </div>
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
              <button
                key={r}
                onClick={() => {
                  onRoleChange(r);
                  setRoleDropOpen(false);
                }}
                className="w-full flex items-center gap-3 px-4 py-3 text-left transition-colors"
                style={{ background: role === r ? "var(--brand-50)" : undefined }}
                onMouseEnter={(e) => {
                  if (role !== r) (e.currentTarget as HTMLElement).style.background = "var(--bg-hover)";
                }}
                onMouseLeave={(e) => {
                  if (role !== r) (e.currentTarget as HTMLElement).style.background = "";
                }}
              >
                <div className="w-2 h-2 rounded-full shrink-0" style={{ background: ROLE_BADGE[r] }} />
                <span className="text-[12px] font-semibold" style={{ fontFamily: "Inter, sans-serif", color: "var(--text-1)" }}>
                  {ROLE_LABELS[r]}
                </span>
                {role === r && <CheckCircle2 style={{ width: 12, height: 12, color: "var(--brand-600)", marginLeft: "auto" }} />}
              </button>
            ))}
          </div>
        )}
      </div>

      {esAdministrador && (
        <button
          type="button"
          onClick={() => setSolicitudesOpen(true)}
          aria-label="Solicitudes de edición"
          className="relative flex items-center justify-center p-2 rounded-xl mr-1 transition-colors"
          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "var(--bg-hover)")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "")}
        >
          <Shield style={{ width: 17, height: 17, color: "var(--text-2)" }} />
          {solicitudesPendientes > 0 && (
            <span
              className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center"
              style={{ background: "var(--brand-600)" }}
            >
              {solicitudesPendientes > 99 ? "99+" : solicitudesPendientes}
            </span>
          )}
        </button>
      )}

      <div ref={notifRef} className="relative hidden sm:block">
        <button
          onClick={() => setNotifOpen((o) => !o)}
          className="relative flex items-center justify-center p-2 rounded-xl mr-1 transition-colors"
          style={{ background: notifOpen ? "var(--brand-50)" : undefined }}
          onMouseEnter={(e) => {
            if (!notifOpen) (e.currentTarget as HTMLElement).style.background = "var(--bg-hover)";
          }}
          onMouseLeave={(e) => {
            if (!notifOpen) (e.currentTarget as HTMLElement).style.background = notifOpen ? "var(--brand-50)" : "";
          }}
        >
          <Bell style={{ width: 17, height: 17, color: notifOpen ? "var(--brand-600)" : "var(--text-2)" }} />
          {alerts.length > 0 && (
            <span
              className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center"
              style={{ background: "var(--brand-600)" }}
            >
              {alerts.length > 99 ? "99+" : alerts.length}
            </span>
          )}
        </button>
        {notifOpen && (
          <div
            className="glass-strong absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl shadow-[var(--elevation-brand-3)] z-40 overflow-hidden animate-morph-enter"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "var(--divider)" }}>
              <span className="font-bold text-[13px]" style={{ fontFamily: "Manrope, sans-serif", color: "var(--text-1)" }}>
                Alertas
              </span>
              <span className="text-white text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: "var(--brand-600)" }}>
                {alerts.length}
              </span>
            </div>
            <div className="max-h-96 overflow-y-auto">
              {alerts.length === 0 ? (
                <p className="px-5 py-8 text-center text-[12px]" style={{ fontFamily: "Inter, sans-serif", color: "var(--text-3)" }}>
                  No tienes alertas pendientes.
                </p>
              ) : (
                alerts.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-start gap-3 px-5 py-3.5 border-b transition-colors"
                    style={{ borderColor: "var(--divider)" }}
                    onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "var(--bg-hover)")}
                    onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "")}
                  >
                    <button
                      onClick={() => acceptAlert(a)}
                      className="flex flex-1 items-start gap-3 text-left"
                      style={{ background: "transparent", border: "none", padding: 0 }}
                    >
                      <div
                        className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                        style={{ background: a.dot }}
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-[12px] leading-tight" style={{ fontFamily: "Inter, sans-serif", color: "var(--text-1)" }}>
                          {a.title}
                        </p>
                        <p className="text-[11px] mt-0.5 whitespace-pre-wrap break-words" style={{ fontFamily: "Inter, sans-serif", color: "var(--text-2)" }}>
                          {a.body}
                        </p>
                        {a.time ? (
                          <p className="text-[10px] mt-0.5" style={{ fontFamily: "Inter, sans-serif", color: "var(--text-3)" }}>
                            {a.time}
                          </p>
                        ) : null}
                      </div>
                    </button>
                    <button
                      onClick={() => removeAlert(a)}
                      aria-label="Quitar alerta"
                      className="shrink-0 p-1 rounded-md transition-colors"
                      style={{ color: "var(--text-3)" }}
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
            {alerts.length > 0 && (
              <div className="px-5 py-3">
                <button
                  onClick={handleMarcarTodas}
                  className="w-full text-center font-bold text-[11px] tracking-wide uppercase transition-opacity hover:opacity-70"
                  style={{ fontFamily: "Inter, sans-serif", color: "var(--brand-600)" }}
                >
                  Marcar todas como leídas
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div ref={profileDRef} className="relative">
        <Avatar url={avatarUrl} initials={initials} size={34} onClick={() => setProfileDropOpen((o) => !o)} />
        {profileDropOpen && (
          <div
            className="glass-strong absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl shadow-[var(--elevation-brand-3)] z-40 overflow-hidden animate-morph-enter"
          >
            <div className="px-5 py-5 flex items-center gap-4 border-b" style={{ borderColor: "var(--divider)" }}>
              <div className="relative group shrink-0">
                <Avatar url={avatarUrl} initials={initials} size={52} />
                <button
                  onClick={() => avatarInput.current?.click()}
                  className="absolute inset-0 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  style={{ background: "rgba(0,0,0,0.5)" }}
                >
                  <Camera style={{ width: 14, height: 14, color: "#fff" }} />
                </button>
                <input
                  ref={avatarInput}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setAvatarUrl(URL.createObjectURL(f));
                  }}
                />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-[14px] leading-tight truncate" style={{ fontFamily: "Manrope, sans-serif", color: "var(--text-1)" }}>
                  {userName}
                </p>
                <p className="text-[11px] mt-0.5 font-semibold" style={{ fontFamily: "Inter, sans-serif", color: "var(--brand-600)" }}>
                  {ROLE_LABELS[role]}
                </p>
              </div>
            </div>
            <div className="p-2">
              <button
                onClick={() => {
                  onProfileOpen();
                  setProfileDropOpen(false);
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-colors text-left hover-lift-premium"
                onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "var(--bg-hover)")}
                onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "")}
              >
                <UserCircle style={{ width: 15, height: 15, color: "var(--text-3)" }} />
                <span className="text-[13px] font-semibold" style={{ fontFamily: "Inter, sans-serif", color: "var(--text-1)" }}>
                  Perfil de Bombero
                </span>
              </button>
              <div style={{ height: 1, background: "var(--divider)", margin: "4px 12px" }} />
              <button
                onClick={() => {
                  onLogoutOpen();
                  setProfileDropOpen(false);
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-colors text-left"
                onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "var(--brand-50)")}
                onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "")}
              >
                <LogOut style={{ width: 15, height: 15, color: "var(--brand-600)" }} />
                <span className="text-[13px] font-semibold" style={{ fontFamily: "Inter, sans-serif", color: "var(--brand-600)" }}>
                  Cerrar Sesión
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      <SolicitudesEdicionAdminModal open={solicitudesOpen} onClose={() => setSolicitudesOpen(false)} />
    </motion.header>
  );
}

