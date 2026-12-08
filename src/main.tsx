import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import App from "./app/App.tsx";
import { ErrorBoundary } from "./app/components/ErrorBoundary.tsx";
import "./styles/index.css";

// Captura de errores globales (async, event handlers) para diagnóstico en móvil.
function persistGlobalError(message: string, stack?: string): void {
  try {
    localStorage.setItem(
      "sub33.lastError",
      JSON.stringify({
        at: new Date().toISOString(),
        label: "global",
        message,
        stack: stack ?? "",
        componentStack: "",
      }),
    );
  } catch {
    /* noop */
  }
}

window.addEventListener("error", (event) => {
  persistGlobalError(event.message || "Error", event.error?.stack);
});
window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  const message =
    reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "Promesa rechazada";
  persistGlobalError(message, reason instanceof Error ? reason.stack : undefined);
});

// Recorta automáticamente los campos de texto nativos al perder el foco.
// Se usa el setter nativo para que React detecte el cambio (evita valores
// "fantasma" con espacios que luego rompen validaciones y búsquedas).
const TRIM_INPUT_TYPES = new Set(["text", "search", "email", "tel", "url"]);

function trimNativeField(el: HTMLInputElement | HTMLTextAreaElement): void {
  const value = el.value;
  const trimmed = value.trim();
  if (trimmed === value) return;
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, trimmed);
  else el.value = trimmed;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

document.addEventListener(
  "blur",
  (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement) {
      const type = (target.type || "text").toLowerCase();
      if (TRIM_INPUT_TYPES.has(type)) trimNativeField(target);
      return;
    }
    if (target instanceof HTMLTextAreaElement) trimNativeField(target);
  },
  true,
);

createRoot(document.getElementById("root")!).render(
  <>
    <ErrorBoundary label="app">
      <App />
    </ErrorBoundary>
    <Toaster position="top-right" richColors closeButton />
  </>,
);
