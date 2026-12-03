const reservationStatusLabels: Record<string, string> = {
  CONFIRMED: "Confirmada",
  IN_USE: "En uso",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
  EXPIRED: "Vencida por falta de retiro"
};

const faultTypeLabels: Record<string, string> = {
  NO_SHOW: "No retiró la notebook a tiempo",
  LATE_CANCELLATION: "Cancelación que suma una falta",
  LATE_RETURN: "Devolvió la notebook con demora"
};

const reservationReasonLabels: Record<string, string> = {
  NO_SHOW: "Venció el plazo para retirar la notebook",
  MANUAL_CANCELLATION: "Cancelada por el estudiante",
  NOTEBOOK_OUT_OF_SERVICE_NO_REPLACEMENT:
    "Cancelada porque la notebook quedó fuera de servicio y no hubo otra disponible; no suma una falta"
};

const auditOperationLabels: Record<string, string> = {
  FAULT_RECORDED: "Falta registrada",
  FAULT_CORRECTED: "Falta corregida",
  FAULT_RETIRED: "Falta retirada",
  SUSPENSION_RECALCULATED: "Suspensión recalculada",
  SUSPENSION_ADJUSTED: "Suspensión ajustada"
};

const auditEntityLabels: Record<string, string> = {
  FAULT: "Falta",
  SUSPENSION: "Suspensión"
};

const notebookStatusLabels: Record<string, string> = {
  AVAILABLE: "Disponible",
  OUT_OF_SERVICE: "Fuera de servicio"
};

const genericLabel = "Información no disponible";

export function reservationStatusLabel(status: string): string {
  return reservationStatusLabels[status] ?? genericLabel;
}

export function reservationStatusTone(
  status: string
): "success" | "warning" | "danger" | "neutral" {
  if (status === "CONFIRMED") return "success";
  if (status === "IN_USE") return "warning";
  if (status === "CANCELLED" || status === "EXPIRED") return "danger";
  return "neutral";
}

export function faultTypeLabel(type: string): string {
  return faultTypeLabels[type] ?? "Falta registrada";
}

export function reservationReasonLabel(reason: string): string {
  return reservationReasonLabels[reason] ?? genericLabel;
}

export function auditOperationLabel(operation: string): string {
  return auditOperationLabels[operation] ?? "Cambio administrativo";
}

export function auditEntityLabel(entityType: string): string {
  return auditEntityLabels[entityType] ?? "Otro";
}

export function auditReasonLabel(reason: string | null): string {
  if (!reason?.trim()) return "—";
  const knownLabel = reservationReasonLabels[reason];
  if (knownLabel) return knownLabel;
  if (
    /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+$/.test(reason) ||
    /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(reason) ||
    /^[0-9a-f]{32}$/i.test(reason)
  ) {
    return "Motivo administrativo registrado";
  }
  return reason;
}

export function notebookStatusLabel(status: string): string {
  return notebookStatusLabels[status] ?? genericLabel;
}

export function plusStatusLabel(isPending: boolean): string {
  return isPending ? "Pendiente · requiere activación" : "Sin plus pendiente";
}
