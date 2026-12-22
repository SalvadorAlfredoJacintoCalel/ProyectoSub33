/**
 * Enfoca y resalta el primer campo inválido visible.
 * Considera campos base (Input/Select/Textarea) que exponen `aria-invalid="true"`
 * o que ya tienen la clase `.field-error-shake`.
 */
export function focusFirstInvalidField(container?: ParentNode | null): HTMLElement | null {
  if (typeof document === "undefined") return null;

  const root: ParentNode = container ?? document;
  const candidates = Array.from(
    root.querySelectorAll<HTMLElement>('[aria-invalid="true"], .field-error-shake'),
  );
  const target = candidates.find((el) => el.offsetParent !== null || el === document.activeElement);
  if (!target) return null;

  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.focus({ preventScroll: true });

  // Reinicia la animación de vibración aunque la clase ya estuviera aplicada.
  target.classList.remove("field-error-shake");
  void target.offsetWidth;
  target.classList.add("field-error-shake");

  return target;
}

/**
 * Igual que `focusFirstInvalidField`, pero espera a que React vuelque los
 * errores al DOM (dos frames) antes de buscar el campo inválido. Útil para
 * llamarlo justo después de `setErrors(...)` en un `handleSubmit`.
 */
export function focusFirstInvalidFieldSoon(container?: ParentNode | null): void {
  if (typeof window === "undefined") return;
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => focusFirstInvalidField(container));
  });
}
