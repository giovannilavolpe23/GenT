import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HttpError, userFacingMessage } from "../../services/authApi";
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
import {
  auditEntityLabel,
  auditOperationLabel,
  auditReasonLabel,
  faultTypeLabel,
  notebookStatusLabel,
  plusStatusLabel,
  reservationStatusLabel,
  reservationStatusTone
} from "../../utils/labels";
import Dropdown from "../../components/Dropdown";
import StatusBadge from "../../components/StatusBadge";
import Toast, { type ToastMessage } from "../../components/Toast";

interface AdminDashboardProps {
  token: string;
  onUnauthorized: () => void;
}

type AdminView = "operation" | "students" | "notebooks";

type ShiftName = "morning" | "afternoon" | "night";

const shifts: Array<{ id: ShiftName; label: string; start: number; end: number }> = [
  { id: "morning", label: "Mañana", start: 7 * 60 + 45, end: 12 * 60 + 45 },
  { id: "afternoon", label: "Tarde", start: 13 * 60, end: 18 * 60 },
  { id: "night", label: "Noche", start: 18 * 60, end: 23 * 60 }
];

function argentinaDateKey(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function minutesInArgentina(value: string): number {
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  return values.hour * 60 + values.minute;
}

function minutesToTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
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
  const [operationLoadError, setOperationLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activatePlus, setActivatePlus] = useState<Record<string, boolean>>({});
  const [markOutOfService, setMarkOutOfService] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [selectedShift, setSelectedShift] = useState<ShiftName>("morning");
  const [selectedDate, setSelectedDate] = useState(argentinaDateKey(new Date()));

  function showToast(kind: ToastMessage["kind"], message: string) {
    setToast({ id: Date.now(), kind, message });
  }

  const handleError = useCallback((requestError: unknown) => {
    if (requestError instanceof HttpError && requestError.status === 401) {
      onUnauthorized();
    } else {
      const message = userFacingMessage(requestError);
      setError(message);
      setToast({ id: Date.now(), kind: "error", message });
    }
  }, [onUnauthorized]);

  const reloadOperation = useCallback(async () => {
    setLoading(true);
    setOperationLoadError(false);
    setError("");
    try {
      const [nextReservations, nextNotebooks] = await Promise.all([
        getAdminReservations(token),
        getNotebooks(token)
      ]);
      setReservations(nextReservations);
      setNotebooks(nextNotebooks);
      if (nextReservations.length > 0) {
        const dates = [...new Set(nextReservations.map((reservation) => argentinaDateKey(reservation.startAt)))].sort();
        const today = argentinaDateKey(new Date());
        setSelectedDate(dates.find((date) => date >= today) ?? dates[0]);
      }
    } catch (requestError) {
      setOperationLoadError(true);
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
      showToast("success", `Entrega registrada para la notebook ${reservation.notebookNumber}.`);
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
      const details = [
        "Devolución registrada.",
        result.faultCreated ? "Se registró una falta." : "No se registró una falta.",
        result.compensationGranted
          ? "Quedó pendiente un plus de 10 minutos para el estudiante afectado. Requiere activación del administrador y no se aplica automáticamente."
          : "No se generó una compensación para otra reserva.",
        `La notebook quedó ${notebookStatusLabel(result.notebookStatus).toLocaleLowerCase("es-AR")}.`
      ];
      setNotice(details.join(" "));
      showToast("success", "Devolución registrada.");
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
      setNotice(`La notebook ${notebook.number} vuelve a estar disponible.`);
      showToast("success", `La notebook ${notebook.number} vuelve a estar disponible.`);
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
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <nav className="tab-row" aria-label="Secciones administrativas">
        <button type="button" className={view === "operation" ? "tab-active" : "button-secondary"} onClick={() => setView("operation")}>
          Reservas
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
        <section className="operation-view" aria-labelledby="admin-reservations-title">
          <header className="workspace-heading operation-heading">
            <div>
              <h1 id="admin-reservations-title">Reservas por turno</h1>
              <p>Consultá las reservas y registrá entregas y devoluciones.</p>
            </div>
            <button type="button" className="button-secondary" onClick={() => void reloadOperation()} disabled={busy || loading}>
              Actualizar
            </button>
          </header>
          {loading ? (
            <div className="loading-state" role="status"><span className="loading-line" />Cargando reservas…</div>
          ) : operationLoadError ? (
            <p className="message message-error" role="alert">
              No pudimos cargar las reservas y las notebooks. Actualizá para intentarlo de nuevo.
            </p>
          ) : (
            <>
              <div className="turn-heading">
                <div>
                  <h2>{new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${selectedDate}T12:00:00`))}</h2>
                  <p>{shifts.find((shift) => shift.id === selectedShift)?.label} · {minutesToTime(shifts.find((shift) => shift.id === selectedShift)!.start)}–{minutesToTime(shifts.find((shift) => shift.id === selectedShift)!.end)}</p>
                </div>
                <div className="date-controls" aria-label="Cambiar fecha">
                  <button type="button" className="icon-button" aria-label="Día anterior" onClick={() => {
                    const date = new Date(`${selectedDate}T12:00:00`);
                    date.setDate(date.getDate() - 1);
                    setSelectedDate(argentinaDateKey(date));
                  }}>
                    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m12 4-6 6 6 6" /></svg>
                  </button>
                  <button type="button" className="icon-button" aria-label="Día siguiente" onClick={() => {
                    const date = new Date(`${selectedDate}T12:00:00`);
                    date.setDate(date.getDate() + 1);
                    setSelectedDate(argentinaDateKey(date));
                  }}>
                    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m8 4 6 6-6 6" /></svg>
                  </button>
                </div>
              </div>
              <div className="timetable-layout">
                <aside className="shift-list" aria-label="Turnos">
                  <strong>Turnos</strong>
                  {shifts.map((shift) => (
                    <button
                      type="button"
                      key={shift.id}
                      className={selectedShift === shift.id ? "shift-selected" : ""}
                      onClick={() => setSelectedShift(shift.id)}
                    >
                      <span>{shift.label}</span><small>{minutesToTime(shift.start)}</small>
                    </button>
                  ))}
                </aside>
                <div className="timetable" aria-label="Agenda de reservas">
                  {(() => {
                    const shift = shifts.find((item) => item.id === selectedShift)!;
                    const dayReservations = reservations.filter((reservation) =>
                      argentinaDateKey(reservation.startAt) === selectedDate &&
                      minutesInArgentina(reservation.startAt) >= shift.start &&
                      minutesInArgentina(reservation.startAt) < shift.end
                    );
                    if (dayReservations.length === 0) {
                      return <div className="timetable-empty"><strong>Sin reservas en este turno</strong><p>Las nuevas reservas confirmadas aparecerán aquí.</p></div>;
                    }
                    const hourMarkers: number[] = [];
                    for (let minute = shift.start; minute < shift.end; minute += 60) hourMarkers.push(minute);
                    return hourMarkers.map((hour) => (
                      <div className="time-row" key={hour}>
                        <div className="time-label">{minutesToTime(hour)}</div>
                        {[0, 15, 30, 45].map((offset) => {
                          const slotStart = hour + offset;
                          const slotEnd = slotStart + 15;
                          const slotReservations = dayReservations.filter((item) =>
                            minutesInArgentina(item.startAt) < slotEnd &&
                            minutesInArgentina(item.endAt) > slotStart
                          );
                          return (
                            <div className={`time-slot${slotReservations.length > 0 ? " time-slot-occupied" : ""}`} key={offset}>
                              <small>{minutesToTime(slotStart)}–{minutesToTime(slotEnd)}</small>
                              {slotReservations.map((reservation) => {
                                const reservationStart = minutesInArgentina(reservation.startAt);
                                const reservationEnd = minutesInArgentina(reservation.endAt);
                                const name = [reservation.firstName, reservation.lastName].filter(Boolean).join(" ") || reservation.studentEmail;
                                if (reservationStart !== slotStart) {
                                  return (
                                    <span className="reservation-continuation" key={reservation.id}>
                                      Continúa: {name} · Notebook {reservation.notebookNumber} · {minutesToTime(reservationStart)}–{minutesToTime(reservationEnd)}
                                    </span>
                                  );
                                }
                                const loanTickets = reservation.loanId
                                  ? reservations.filter((item) => item.loanId === reservation.loanId && (item.status === "IN_USE" || item.status === "COMPLETED"))
                                  : [];
                                const returnCandidate = loanTickets.find((item) => item.status === "IN_USE") ?? loanTickets[0];
                                const activeLoanPrimary = reservation.loanStatus === "ACTIVE" && returnCandidate?.id === reservation.id;
                                return (
                                  <div className="time-slot-reservation" key={reservation.id}>
                                    <button
                                      type="button"
                                      className={reservation.status === "IN_USE" ? "reservation-entry reservation-live" : "reservation-entry"}
                                      onClick={() => {
                                        if (reservation.status === "CONFIRMED" && !reservation.loanId) void handleDeliver(reservation);
                                        else if (activeLoanPrimary && reservation.loanId) void handleReturn(reservation);
                                      }}
                                      disabled={busy || (!((reservation.status === "CONFIRMED" && !reservation.loanId) || activeLoanPrimary))}
                                    >
                                      <strong>{name}</strong>
                                      <span className="reservation-time">
                                        {minutesToTime(reservationStart)}–{minutesToTime(reservationEnd)}
                                      </span>
                                      <span className="reservation-meta">
                                        <span className="tabular-data">Notebook {reservation.notebookNumber}</span>
                                        <StatusBadge tone={reservationStatusTone(reservation.status)}>
                                          {reservationStatusLabel(reservation.status)}
                                        </StatusBadge>
                                      </span>
                                      {(reservation.status === "CONFIRMED" && !reservation.loanId) && (
                                        <span>Registrar entrega</span>
                                      )}
                                      {activeLoanPrimary && <span>Registrar devolución</span>}
                                    </button>
                                    {reservation.status === "CONFIRMED" && reservation.plusAvailable && (
                                      <>
                                        <label className="inline-check compact-check">
                                          <input type="checkbox" checked={activatePlus[reservation.id] ?? false} onChange={(event) => setActivatePlus((current) => ({ ...current, [reservation.id]: event.target.checked }))} disabled={busy} />
                                          Activar el plus de 10 minutos en esta entrega
                                        </label>
                                        <small className="table-note">Solo se activa si marcás esta opción al registrar la entrega.</small>
                                      </>
                                    )}
                                    {activeLoanPrimary && (
                                      <label className="inline-check compact-check">
                                        <input type="checkbox" checked={markOutOfService[reservation.loanId!] ?? false} onChange={(event) => setMarkOutOfService((current) => ({ ...current, [reservation.loanId!]: event.target.checked }))} disabled={busy} />
                                        Marcar fuera de servicio al recibirla
                                      </label>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    ));
                  })()}
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {view === "students" && (
        <section className="panel" aria-labelledby="admin-students-title">
          <h2 id="admin-students-title">Buscar estudiantes y administrar faltas y suspensiones</h2>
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
          <p className="field-help">Ingresá apellido, curso o ambos. La búsqueda encuentra coincidencias parciales.</p>
          {students.length > 0 && (
            <div className="table-scroll">
              <table>
                <thead><tr><th>Estudiante</th><th>Correo electrónico</th><th>Curso</th><th></th></tr></thead>
                <tbody>
                  {students.map((student) => (
                    <tr key={student.userId}>
                      <td>{student.lastName}, {student.firstName}</td>
                      <td>{student.email}</td>
                      <td>{student.course}</td>
                      <td>
                        <button type="button" className="button-secondary" onClick={() => void handleSelectStudent(student)} disabled={busy}>
                          Ver faltas y suspensiones
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {studentSearchCompleted && students.length === 0 && !busy && (
            <p className="empty-state">No se encontraron estudiantes con esos filtros.</p>
          )}
          {selectedStudent && (
            <section className="nested-panel" aria-labelledby="student-discipline-admin-title">
              <h3 id="student-discipline-admin-title">
                Faltas y suspensiones de {selectedStudent.firstName} {selectedStudent.lastName}
              </h3>
              {discipline ? (
                <DisciplineEditor
                  token={token}
                  discipline={discipline}
                  onChange={updateDiscipline}
                  onUnauthorized={onUnauthorized}
                  onError={(message) => {
                    setError(message);
                    if (message) showToast("error", message);
                  }}
                  onSuccess={(message) => showToast("success", message)}
                />
              ) : (
                <p role="status">Cargando faltas y suspensiones…</p>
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
          {loading ? <p role="status">Cargando inventario…</p> : operationLoadError ? (
            <p className="message message-error" role="alert">
              No pudimos cargar las notebooks. Actualizá para intentarlo de nuevo.
            </p>
          ) : (
            <ul className="notebook-grid">
              {notebooks.map((notebook) => (
                <li
                  key={notebook.number}
                  className={notebook.status === "OUT_OF_SERVICE" ? "notebook-card notebook-out" : "notebook-card"}
                >
                  <strong>Notebook {notebook.number}</strong>
                  <StatusBadge tone={notebook.status === "AVAILABLE" ? "success" : "danger"}>
                    {notebookStatusLabel(notebook.status)}
                  </StatusBadge>
                  {notebook.status === "OUT_OF_SERVICE" && (
                    <button type="button" className="button-secondary" onClick={() => void handleRestoreNotebook(notebook)} disabled={busy}>
                      Volver a habilitar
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
  onSuccess: (message: string) => void;
}

function DisciplineEditor({
  token,
  discipline,
  onChange,
  onUnauthorized,
  onError,
  onSuccess
}: DisciplineEditorProps) {
  const [suspendedUntil, setSuspendedUntil] = useState(
    discipline.suspendedUntil ? toDateTimeLocal(discipline.suspendedUntil) : ""
  );
  const [suspensionReason, setSuspensionReason] = useState("");
  const [savingSuspension, setSavingSuspension] = useState(false);
  const [liftConfirmOpen, setLiftConfirmOpen] = useState(false);
  const [liftReason, setLiftReason] = useState("");
  const [liftingSuspension, setLiftingSuspension] = useState(false);
  const suspensionActive = Boolean(
    discipline.suspendedUntil && new Date(discipline.suspendedUntil) > new Date()
  );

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
      onSuccess(suspendedUntil ? "Suspensión actualizada." : "Suspensión retirada.");
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) onUnauthorized();
      else onError(userFacingMessage(requestError));
    } finally {
      setSavingSuspension(false);
    }
  }

  async function handleLiftSuspension() {
    setLiftingSuspension(true);
    onError("");
    try {
      const updated = await adjustSuspension(token, discipline.studentId, null, liftReason);
      onChange(updated);
      setLiftConfirmOpen(false);
      setLiftReason("");
      onSuccess("Suspensión levantada. El estudiante ya puede reservar.");
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) onUnauthorized();
      else onError(userFacingMessage(requestError));
    } finally {
      setLiftingSuspension(false);
    }
  }

  return (
    <>
      <div className="discipline-admin-summary">
        <div>
          <strong>Plus de 10 minutos</strong>
          <StatusBadge tone={discipline.plusPending ? "success" : "neutral"}>
            {plusStatusLabel(discipline.plusPending)}
          </StatusBadge>
          {discipline.plusPending && (
            <small>Debe activarse al registrar una entrega; no se aplica automáticamente.</small>
          )}
        </div>
        <div>
          <strong>Suspensión</strong>
          <StatusBadge tone={suspensionActive ? "danger" : "success"}>
            {suspensionActive ? "Vigente" : "Sin suspensión"}
          </StatusBadge>
          {suspensionActive && (
            <small>{formatDateTime(discipline.suspendedUntil!)}</small>
          )}
        </div>
      </div>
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
      {suspensionActive && (
        <div className="lift-suspension">
          {!liftConfirmOpen ? (
            <button
              type="button"
              className="danger-button"
              onClick={() => setLiftConfirmOpen(true)}
              disabled={savingSuspension || liftingSuspension}
            >
              Quitar suspensión
            </button>
          ) : (
            <div className="lift-confirm" role="alertdialog" aria-label="Confirmar levantamiento de suspensión">
              <p className="modal-copy">
                ¿Levantás la suspensión vigente? El estudiante va a poder crear reservas de inmediato.
                La acción queda registrada en el historial.
              </p>
              <label>
                Motivo (opcional)
                <input value={liftReason} onChange={(event) => setLiftReason(event.target.value)} />
              </label>
              <div className="button-row">
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => {
                    setLiftConfirmOpen(false);
                    setLiftReason("");
                  }}
                  disabled={liftingSuspension}
                >
                  Volver
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => void handleLiftSuspension()}
                  disabled={liftingSuspension}
                >
                  {liftingSuspension ? "Levantando…" : "Confirmar levantamiento"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <h4>Faltas</h4>
      {discipline.faults.length === 0 ? <p className="empty-state">No hay faltas registradas.</p> : (
        <div className="fault-edit-list">
          {discipline.faults.map((fault) => (
            <FaultEditor
              key={fault.id}
              fault={fault}
              token={token}
              onChange={onChange}
              onUnauthorized={onUnauthorized}
              onError={onError}
              onSuccess={onSuccess}
            />
          ))}
        </div>
      )}

      <h4>Historial de cambios</h4>
      {discipline.audit.length === 0 ? <p className="empty-state">No hay cambios administrativos.</p> : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Fecha</th><th>Acción</th><th>Cambio sobre</th><th>Motivo</th></tr></thead>
            <tbody>
              {discipline.audit.map((entry) => (
                <tr key={entry.id}>
                  <td className="tabular-data">{formatDateTime(entry.createdAt)}</td>
                  <td>{auditOperationLabel(entry.operation)}</td>
                  <td>{auditEntityLabel(entry.entityType)}</td>
                  <td>{auditReasonLabel(entry.reason)}</td>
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
  onSuccess: (message: string) => void;
}

function FaultEditor({
  fault,
  token,
  onChange,
  onUnauthorized,
  onError,
  onSuccess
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
      onSuccess("Falta actualizada.");
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) onUnauthorized();
      else onError(userFacingMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="fault-editor" onSubmit={handleSave}>
      <p>{faultTypeLabel(fault.type)}</p>
      <Dropdown
        label="Tipo"
        value={type}
        options={[
          { value: "NO_SHOW", label: faultTypeLabel("NO_SHOW") },
          { value: "LATE_CANCELLATION", label: faultTypeLabel("LATE_CANCELLATION") },
          { value: "LATE_RETURN", label: faultTypeLabel("LATE_RETURN") }
        ]}
        onChange={(value) => setType(value as FaultType)}
        disabled={saving}
      />
      <label>
        Fecha y hora de la falta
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
