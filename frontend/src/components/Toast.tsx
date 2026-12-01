import { useEffect, useRef, useState } from "react";

export type ToastKind = "success" | "warning" | "error" | "info";

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export default function Toast({ toast, onDismiss }: ToastProps) {
  const [leaving, setLeaving] = useState(false);
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  const manualDismissTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!toast) return;
    setLeaving(false);
    const leaveTimer = window.setTimeout(() => setLeaving(true), 4780);
    const dismissTimer = window.setTimeout(() => dismissRef.current(), 5000);
    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(dismissTimer);
      if (manualDismissTimer.current !== null) {
        window.clearTimeout(manualDismissTimer.current);
        manualDismissTimer.current = null;
      }
    };
  }, [toast?.id]);

  if (!toast) return null;

  function dismiss() {
    if (leaving) return;
    setLeaving(true);
    manualDismissTimer.current = window.setTimeout(() => {
      manualDismissTimer.current = null;
      dismissRef.current();
    }, 220);
  }

  const icon = {
    success: <path d="m4 10 4 4 8-8" />,
    warning: <><path d="M10 3 2 17h16L10 3Z" /><path d="M10 8v4m0 2h.01" /></>,
    error: <><circle cx="10" cy="10" r="7" /><path d="m7.5 7.5 5 5m0-5-5 5" /></>,
    info: <><circle cx="10" cy="10" r="7" /><path d="M10 9v4m0-7h.01" /></>
  }[toast.kind];

  return (
    <div
      className={`toast toast-${toast.kind}${leaving ? " is-leaving" : ""}`}
      role={toast.kind === "error" ? "alert" : "status"}
      aria-live={toast.kind === "error" ? "assertive" : "polite"}
    >
      <span className="toast-icon" aria-hidden="true">
        <svg viewBox="0 0 20 20" focusable="false">{icon}</svg>
      </span>
      <span className="toast-message">{toast.message}</span>
      <button type="button" className="icon-button toast-close" onClick={dismiss} aria-label="Cerrar mensaje">
        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <path d="m5 5 10 10M15 5 5 15" />
        </svg>
      </button>
      <span className="toast-progress" aria-hidden="true" />
    </div>
  );
}
