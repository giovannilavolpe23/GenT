import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HttpError } from "../../services/authApi";
import {
  adjustSuspension,
  deliverReservation,
  getAdminDiscipline,
  getAdminReservations,
  getNotebooks,
  restoreNotebook,
  returnLoan,
  searchStudents,
  updateFault,
  type AdminDiscipline,
  type AdminReservation,
  type AdminStudent,
  type Fault,
  type FaultType,
  type Notebook
} from "../../services/resourceApi";
import { dateTimeLocalToIso, formatDateTime, toDateTimeLocal } from "../../utils/dateTime";

interface AdminDashboardProps {
  token: string;
  onUnauthorized: () => void;
}

type AdminView = "operation" | "students" | "notebooks";

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : "Ocurrió un error inesperado.";
}

function statusLabel(status: AdminReservation["status"]): string {
  const labels: Record<AdminReservation["status"], string> = {
    CONFIRMED: "Confirmada",
    IN_USE: "En uso",
    COMPLETED: "Completada",
    CANCELLED: "Cancelada",
    EXPIRED: "Vencida"
  };
  return labels[status];
}

export default function AdminDashboard({
  token,
  onUnauthorized
}: AdminDashboardProps) {
  const [view, setView] = useState<AdminView>("operation");
  const [reservations, setReservations] = useState<AdminReservation[]>([]);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [studentSearchCompleted, setStudentSearchCompleted] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<AdminStudent | null>(null);
  const [discipline, setDiscipline] = useState<AdminDiscipline | null>(null);
  const [lastName, setLastName] = useState("");
  const [course, setCourse] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activatePlus, setActivatePlus] = useState<Record<string, boolean>>({});
  const [markOutOfService, setMarkOutOfService] = useState<Record<string, boolean>>({});
  const [closedLoanIds, setClosedLoanIds] = useState<Set<string>>(() => new Set());

  const handleError = useCallback((requestError: unknown) => {
    if (requestError instanceof HttpError && requestError.status === 401) {
      onUnauthorized();
    } else {
      setError(messageFrom(requestError));
    }
  }, [onUnauthorized]);

  const reloadOperation = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextReservations, nextNotebooks] = await Promise.all([
        getAdminReservations(token),
        getNotebooks(token)
      ]);
      setReservations(nextReservations);
      setNotebooks(nextNotebooks);
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setLoading(false);
    }
  }, [handleError, token]);

  useEffect(() => {
    void reloadOperation();
  }, [reloadOperation]);

  async function handleSearchStudents(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!lastName.trim() && !course.trim()) {
      setError("Ingresá un apellido o un curso para buscar.");
      return;
    }
    setBusy(true);
    try {
      setStudents(await searchStudents(token, lastName, course));
      setStudentSearchCompleted(true);
      setSelectedStudent(null);
      setDiscipline(null);
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectStudent(student: AdminStudent) {
    setSelectedStudent(student);
    setDiscipline(null);
    setError("");
    setBusy(true);
    try {
      setDiscipline(await getAdminDiscipline(token, student.userId));
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeliver(reservation: AdminReservation) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await deliverReservation(token, reservation.id, activatePlus[reservation.id] ?? false);
      setNotice(`Entrega registrada para la notebook ${reservation.notebookNumber}.`);
      await reloadOperation();
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setBusy(false);
    }
  }

  async function handleReturn(reservation: AdminReservation) {
    const loanId = reservation.loanId;
    if (!loanId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await returnLoan(
        token,
        loanId,
        markOutOfService[loanId] ?? false
      );
      setClosedLoanIds((current) => new Set(current).add(loanId));
      const details = [
        "Devolución registrada.",
        result.faultCreated ? "Se registró una falta." : "No se registró una falta.",
        result.compensationGranted
          ? "Se otorgó un plus al estudiante afectado."
          : "No se otorgó una compensación.",
        result.notebookStatus === "OUT_OF_SERVICE"
          ? "Notebook marcada fuera de servicio."
          : "Notebook disponible."
      ];
      setNotice(details.join(" "));
      await reloadOperation();
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreNotebook(notebook: Notebook) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await restoreNotebook(token, notebook.number);
      setNotice(`Notebook ${notebook.number} rehabilitada.`);
      await reloadOperation();
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setBusy(false);
    }
  }

  function updateDiscipline(next: AdminDiscipline) {
    setDiscipline(next);
  }

  return (
    <div className="dashboard">
      <nav className="tab-row" aria-label="Secciones administrativas">
        <button type="button" className={view === "operation" ? "tab-active" : "button-secondary"} onClick={() => setView("operation")}>
          Operación
        </button>
        <button type="button" className={view === "students" ? "tab-active" : "button-secondary"} onClick={() => setView("students")}>
          Estudiantes
        </button>
        <button type="button" className={view === "notebooks" ? "tab-active" : "button-secondary"} onClick={() => setView("notebooks")}>
          Notebooks
        </button>
      </nav>
      {error && <p className="message message-error" role="alert">{error}</p>}
      {notice && <p className="message message-success" role="status">{notice}</p>}

      {view === "operation" && (
        <section className="panel" aria-labelledby="admin-reservations-title">
          <div className="section-heading">
            <h2 id="admin-reservations-title">Reservas y préstamos</h2>
            <button type="button" className="button-secondary" onClick={() => void reloadOperation()} disabled={busy}>
              Actualizar
            </button>
          </div>
          {loading ? (
            <p role="status">Cargando reservas…</p>
          ) : reservations.length === 0 ? (
            <p>No hay reservas para mostrar.</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Estudiante</th><th>Inicio</th><th>Fin</th><th>Notebook</th><th>Estado</th><th>Plus</th><th>Acciones</th></tr>
                </thead>
                <tbody>
                  {reservations.map((reservation) => {
                    const loanTickets = reservation.loanId
                      ? reservations.filter((item) =>
                        item.loanId === reservation.loanId &&
                        (item.status === "IN_USE" || item.status === "COMPLETED")
                      )
                      : [];
                    const returnCandidate =
                      loanTickets.find((item) => item.status === "IN_USE") ?? loanTickets[0];
                    const activeLoanPrimary = Boolean(
                      reservation.loanId &&
                      !closedLoanIds.has(reservation.loanId) &&
                      returnCandidate?.id === reservation.id
                    );
                    return (
                      <tr key={reservation.id}>
                        <td>
                          {[reservation.firstName, reservation.lastName].filter(Boolean).join(" ") || reservation.studentEmail}
                          <small className="table-note">{reservation.course ?? ""}</small>
                        </td>
                        <td>{formatDateTime(reservation.startAt)}</td>
                        <td>{formatDateTime(reservation.endAt)}</td>
                        <td>{reservation.notebookNumber}</td>
                        <td>
                          {statusLabel(reservation.status)}
                          {reservation.reason && <small className="table-note">{reservation.reason}</small>}
                        </td>
                        <td>{reservation.plusAvailable ? "Pendiente" : "—"}</td>
                        <td className="actions-cell">
                          {reservation.status === "CONFIRMED" && !reservation.loanId && (
                            <>
                              {reservation.plusAvailable && (
                                <label className="inline-check">
                                  <input
                                    type="checkbox"
                                    checked={activatePlus[reservation.id] ?? false}
                                    onChange={(event) => setActivatePlus((current) => ({
                                      ...current,
                                      [reservation.id]: event.target.checked
                                    }))}
                                    disabled={busy}
                                  />
                                  Activar plus
                                </label>
                              )}
                              <button type="button" disabled={busy} onClick={() => void handleDeliver(reservation)}>
                                Registrar entrega
                              </button>
                            </>
                          )}
                          {activeLoanPrimary && reservation.loanId && (
                            <>
                              {reservation.status === "COMPLETED" && (
                                <small className="table-note">
                                  El ticket terminó; el préstamo físico puede seguir activo.
                                </small>
                              )}
                              <label className="inline-check">
                                <input
                                  type="checkbox"
                                  checked={markOutOfService[reservation.loanId] ?? false}
                                  onChange={(event) => setMarkOutOfService((current) => ({
                                    ...current,
                                    [reservation.loanId!]: event.target.checked
                                  }))}
                                  disabled={busy}
                                />
                                Marcar fuera de servicio
                              </label>
                              <button type="button" disabled={busy} onClick={() => void handleReturn(reservation)}>
                                Registrar devolución
                              </button>
                            </>
                          )}
                          {reservation.status !== "CONFIRMED" && reservation.status !== "IN_USE" && "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {view === "students" && (
        <section className="panel" aria-labelledby="admin-students-title">
          <h2 id="admin-students-title">Buscar estudiantes y administrar disciplina</h2>
          <form className="form-grid search-grid" onSubmit={handleSearchStudents}>
            <label>
              Apellido
              <input
                value={lastName}
                onChange={(event) => {
                  setLastName(event.target.value);
                  setStudentSearchCompleted(false);
                  setStudents([]);
                  setSelectedStudent(null);
                  setDiscipline(null);
                }}
              />
            </label>
            <label>
              Curso
              <input
                value={course}
                onChange={(event) => {
                  setCourse(event.target.value);
                  setStudentSearchCompleted(false);
                  setStudents([]);
                  setSelectedStudent(null);
                  setDiscipline(null);
                }}
                placeholder="Ej.: 3°2"
              />
            </label>
            <button type="submit" disabled={busy}>{busy ? "Buscando…" : "Buscar"}</button>
          </form>
          <p className="field-help">Ingresá apellido, curso o ambos; la búsqueda coincide parcialmente.</p>
          {students.length > 0 && (
            <div className="table-scroll">
              <table>
                <thead><tr><th>Estudiante</th><th>Email</th><th>Curso</th><th></th></tr></thead>
                <tbody>
                  {students.map((student) => (
                    <tr key={student.userId}>
                      <td>{student.lastName}, {student.firstName}</td>
                      <td>{student.email}</td>
                      <td>{student.course}</td>
                      <td>
                        <button type="button" className="button-secondary" onClick={() => void handleSelectStudent(student)} disabled={busy}>
                          Ver disciplina
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {studentSearchCompleted && students.length === 0 && !busy && (
            <p>No se encontraron estudiantes con esos filtros.</p>
          )}
          {selectedStudent && (
            <section className="nested-panel" aria-labelledby="student-discipline-admin-title">
              <h3 id="student-discipline-admin-title">
                Estado disciplinario: {selectedStudent.firstName} {selectedStudent.lastName}
              </h3>
              {discipline ? (
                <DisciplineEditor
                  token={token}
                  discipline={discipline}
                  onChange={updateDiscipline}
                  onUnauthorized={onUnauthorized}
                  onError={setError}
                />
              ) : (
                <p role="status">Cargando disciplina…</p>
              )}
            </section>
          )}
        </section>
      )}

      {view === "notebooks" && (
        <section className="panel" aria-labelledby="admin-notebooks-title">
          <div className="section-heading">
            <h2 id="admin-notebooks-title">Inventario de notebooks</h2>
            <button type="button" className="button-secondary" onClick={() => void reloadOperation()} disabled={busy}>
              Actualizar
            </button>
          </div>
          {loading ? <p role="status">Cargando inventario…</p> : (
            <ul className="notebook-grid">
              {notebooks.map((notebook) => (
                <li
                  key={notebook.number}
                  className={notebook.status === "OUT_OF_SERVICE" ? "notebook-card notebook-out" : "notebook-card"}
                >
                  <strong>Notebook {notebook.number}</strong>
                  <span>{notebook.status === "AVAILABLE" ? "Disponible" : "Fuera de servicio"}</span>
                  {notebook.status === "OUT_OF_SERVICE" && (
                    <button type="button" className="button-secondary" onClick={() => void handleRestoreNotebook(notebook)} disabled={busy}>
                      Rehabilitar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

interface DisciplineEditorProps {
  token: string;
  discipline: AdminDiscipline;
  onChange: (discipline: AdminDiscipline) => void;
  onUnauthorized: () => void;
  onError: (message: string) => void;
}

function DisciplineEditor({
  token,
  discipline,
  onChange,
  onUnauthorized,
  onError
}: DisciplineEditorProps) {
  const [suspendedUntil, setSuspendedUntil] = useState(
    discipline.suspendedUntil ? toDateTimeLocal(discipline.suspendedUntil) : ""
  );
  const [suspensionReason, setSuspensionReason] = useState("");
  const [savingSuspension, setSavingSuspension] = useState(false);

  useEffect(() => {
    setSuspendedUntil(
      discipline.suspendedUntil ? toDateTimeLocal(discipline.suspendedUntil) : ""
    );
  }, [discipline.suspendedUntil]);

  async function handleSuspension(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingSuspension(true);
    onError("");
    try {
      const updated = await adjustSuspension(
        token,
        discipline.studentId,
        suspendedUntil ? dateTimeLocalToIso(suspendedUntil) : null,
        suspensionReason
      );
      onChange(updated);
      setSuspensionReason("");
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) onUnauthorized();
      else onError(messageFrom(requestError));
    } finally {
      setSavingSuspension(false);
    }
  }

  return (
    <>
      <p>Plus pendiente: <strong>{discipline.plusPending ? "Sí" : "No"}</strong></p>
      <p>
        Suspensión vigente:{" "}
        {discipline.suspendedUntil ? formatDateTime(discipline.suspendedUntil) : "Ninguna"}
      </p>
      <form className="form-grid" onSubmit={handleSuspension}>
        <label>
          Ajustar suspensión hasta
          <input
            type="datetime-local"
            value={suspendedUntil}
            onChange={(event) => setSuspendedUntil(event.target.value)}
          />
        </label>
        <label>
          Motivo (opcional)
          <input value={suspensionReason} onChange={(event) => setSuspensionReason(event.target.value)} />
        </label>
        <p className="field-help form-note">Dejar la fecha vacía retira la suspensión vigente.</p>
        <button type="submit" disabled={savingSuspension}>
          {savingSuspension ? "Guardando…" : "Guardar suspensión"}
        </button>
      </form>

      <h4>Faltas</h4>
      {discipline.faults.length === 0 ? <p>No hay faltas registradas.</p> : (
        <div className="fault-edit-list">
          {discipline.faults.map((fault) => (
            <FaultEditor
              key={fault.id}
              fault={fault}
              token={token}
              onChange={onChange}
              onUnauthorized={onUnauthorized}
              onError={onError}
            />
          ))}
        </div>
      )}

      <h4>Historial administrativo</h4>
      {discipline.audit.length === 0 ? <p>No hay cambios administrativos.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Fecha</th><th>Operación</th><th>Entidad</th><th>Motivo</th></tr></thead>
            <tbody>
              {discipline.audit.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatDateTime(entry.createdAt)}</td>
                  <td>{entry.operation}</td>
                  <td>{entry.entityType}</td>
                  <td>{entry.reason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

interface FaultEditorProps {
  fault: Fault;
  token: string;
  onChange: (discipline: AdminDiscipline) => void;
  onUnauthorized: () => void;
  onError: (message: string) => void;
}

function FaultEditor({
  fault,
  token,
  onChange,
  onUnauthorized,
  onError
}: FaultEditorProps) {
  const [type, setType] = useState<FaultType>(fault.type);
  const [occurredAt, setOccurredAt] = useState(toDateTimeLocal(fault.occurredAt));
  const [active, setActive] = useState(fault.active);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onError("");
    try {
      onChange(await updateFault(token, fault.id, {
        type,
        occurredAt: dateTimeLocalToIso(occurredAt),
        active,
        reason: reason.trim() || undefined
      }));
      setReason("");
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) onUnauthorized();
      else onError(messageFrom(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="fault-editor" onSubmit={handleSave}>
      <p>Falta de reserva {fault.reservationId.slice(0, 8)}</p>
      <label>
        Tipo
        <select value={type} onChange={(event) => setType(event.target.value as FaultType)}>
          <option value="NO_SHOW">No retiró</option>
          <option value="LATE_CANCELLATION">Cancelación tardía</option>
          <option value="LATE_RETURN">Devolución tardía</option>
        </select>
      </label>
      <label>
        Ocurrida
        <input type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} required />
      </label>
      <label className="inline-check">
        <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
        Falta activa
      </label>
      <label>
        Motivo del cambio (opcional)
        <input value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <button type="submit" className="button-secondary" disabled={saving}>
        {saving ? "Guardando…" : "Guardar corrección"}
      </button>
    </form>
  );
}
