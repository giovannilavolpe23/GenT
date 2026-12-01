import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HttpError, userFacingMessage } from "../../services/authApi";
import {
  cancelReservation,
  createReservation,
  getCourses,
  getOwnDiscipline,
  getOwnReservations,
  getProfile,
  saveProfile,
  type Discipline,
  type Reservation,
  type StudentProfile
} from "../../services/resourceApi";
import { dateTimeLocalToIso, formatDateTime } from "../../utils/dateTime";
import Dropdown from "../../components/Dropdown";
import Modal from "../../components/Modal";
import StatusBadge, { type StatusTone } from "../../components/StatusBadge";
import Toast, { type ToastMessage } from "../../components/Toast";

interface StudentDashboardProps {
  token: string;
  onUnauthorized: () => void;
  openProfileSignal: number;
}

function statusLabel(status: Reservation["status"]): string {
  const labels: Record<Reservation["status"], string> = {
    CONFIRMED: "Confirmada",
    IN_USE: "En uso",
    COMPLETED: "Completada",
    CANCELLED: "Cancelada",
    EXPIRED: "Vencida"
  };
  return labels[status];
}

function statusTone(status: Reservation["status"]): StatusTone {
  if (status === "CONFIRMED") return "success";
  if (status === "IN_USE") return "warning";
  if (status === "CANCELLED" || status === "EXPIRED") return "danger";
  return "neutral";
}

export default function StudentDashboard({
  token,
  onUnauthorized,
  openProfileSignal
}: StudentDashboardProps) {
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [courses, setCourses] = useState<string[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [discipline, setDiscipline] = useState<Discipline | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [course, setCourse] = useState("");
  const [startAt, setStartAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Reservation | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const suspensionActive = Boolean(
    discipline?.suspendedUntil && new Date(discipline.suspendedUntil) > new Date()
  );
  const activeFaultCount = discipline?.faults.filter((fault) => fault.active).length ?? 0;

  function showToast(kind: ToastMessage["kind"], message: string) {
    setToast({ id: Date.now(), kind, message });
  }

  useEffect(() => {
    if (openProfileSignal > 0) setProfileOpen(true);
  }, [openProfileSignal]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextProfile, nextCourses, nextReservations, nextDiscipline] = await Promise.all([
        getProfile(token),
        getCourses(),
        getOwnReservations(token),
        getOwnDiscipline(token)
      ]);
      setProfile(nextProfile);
      setCourses(nextCourses);
      setReservations(nextReservations);
      setDiscipline(nextDiscipline);
      setFirstName(nextProfile?.firstName ?? "");
      setLastName(nextProfile?.lastName ?? "");
      setCourse(nextProfile?.course ?? "");
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) {
        onUnauthorized();
        return;
      }
      const message = userFacingMessage(requestError);
      setError(message);
      showToast("error", message);
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized, token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const saved = await saveProfile(token, { firstName, lastName, course });
      setProfile(saved);
      showToast("success", "Perfil actualizado correctamente.");
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) {
        onUnauthorized();
      } else {
        const message = userFacingMessage(requestError);
        setError(message);
        showToast("error", message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateReservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await createReservation(
        token,
        dateTimeLocalToIso(startAt),
        durationMinutes
      );
      showToast("success", `Reserva confirmada. Notebook ${created.notebookNumber}.`);
      setStartAt("");
      await reload();
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) {
        onUnauthorized();
      } else {
        const message = userFacingMessage(requestError);
        setError(message);
        showToast("error", message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(reservation: Reservation) {
    setCancelTarget(null);
    setBusy(true);
    setError("");
    try {
      await cancelReservation(token, reservation.id);
      showToast("success", "Reserva cancelada.");
      await reload();
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) {
        onUnauthorized();
      } else {
        const message = userFacingMessage(requestError);
        setError(message);
        showToast("error", message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dashboard">
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      {error && <p className="message message-error" role="alert">{error}</p>}
      {loading ? (
        <div className="loading-state" role="status"><span className="loading-line" />Cargando tus datos…</div>
      ) : (
        <>
          <header className="workspace-heading">
            <div>
              <h1>Mi espacio</h1>
              <p>Reservá, consultá tus tickets y revisá tu estado.</p>
            </div>
          </header>

          <Modal open={profileOpen} title="Mi perfil" onClose={() => setProfileOpen(false)}>
            <p className="modal-copy">Tus datos se usan para identificar tus reservas.</p>
            <form className="form-grid" onSubmit={handleSaveProfile}>
              <label>
                Nombre
                <input required value={firstName} onChange={(event) => setFirstName(event.target.value)} />
              </label>
              <label>
                Apellido
                <input required value={lastName} onChange={(event) => setLastName(event.target.value)} />
              </label>
              <Dropdown
                label="Curso"
                required
                value={course}
                placeholder="Seleccioná tu curso"
                options={courses.map((item) => ({ value: item, label: item }))}
                onChange={setCourse}
                disabled={busy}
              />
              <button type="submit" disabled={busy || !course}>{busy ? "Guardando…" : "Guardar perfil"}</button>
            </form>
          </Modal>

          <section className="student-reservation" aria-labelledby="student-reservation-create-title">
            <div className="section-heading">
              <h2 id="student-reservation-create-title">Reservar notebook</h2>
              {profile ? (
                <span className="profile-summary">{profile.firstName} {profile.lastName}</span>
              ) : (
                <StatusBadge tone={error ? "danger" : "warning"}>
                  {error ? "No pudimos consultar tu perfil" : "Perfil pendiente"}
                </StatusBadge>
              )}
            </div>
            {!profile && <p className="message message-info">Primero completá y guardá tu perfil.</p>}
            {discipline?.suspendedUntil && new Date(discipline.suspendedUntil) > new Date() && (
              <p className="message message-info">
                Tenés una suspensión vigente hasta {formatDateTime(discipline.suspendedUntil)}.
              </p>
            )}
            <form className="form-grid" onSubmit={handleCreateReservation}>
              <label>
                Inicio
                <input
                  type="datetime-local"
                  required
                  value={startAt}
                  onChange={(event) => setStartAt(event.target.value)}
                  disabled={!profile || busy}
                />
              </label>
              <Dropdown
                label="Duración"
                value={durationMinutes}
                options={Array.from({ length: 16 }, (_, index) => (index + 1) * 15).map((minutes) => ({
                  value: String(minutes),
                  label: minutes < 60 ? `${minutes} minutos` : `${minutes / 60} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`
                }))}
                onChange={(value) => setDurationMinutes(Number(value))}
                disabled={!profile || busy}
              />
              <p className="field-help form-note">
                El horario y la disponibilidad se confirman al enviar tu solicitud.
              </p>
              <button type="submit" disabled={!profile || busy}>
                {busy ? "Procesando…" : "Solicitar reserva"}
              </button>
            </form>
          </section>

          <section className="panel" aria-labelledby="student-reservations-title">
            <div className="section-heading">
              <h2 id="student-reservations-title">Mis reservas</h2>
              <button type="button" className="button-secondary" onClick={() => void reload()} disabled={busy}>
                Actualizar
              </button>
            </div>
            {reservations.length === 0 ? (
              <div className="empty-state">
                <span className="empty-check" aria-hidden="true">✓</span>
                <p>Todavía no tenés reservas.</p>
              </div>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr><th>Inicio</th><th>Fin</th><th>Notebook</th><th>Estado</th><th>Compensación</th><th>Acción</th></tr>
                  </thead>
                  <tbody>
                    {reservations.map((reservation) => (
                      <tr key={reservation.id}>
                        <td className="tabular-data">{formatDateTime(reservation.startAt)}</td>
                        <td className="tabular-data">{formatDateTime(reservation.endAt)}</td>
                        <td className="tabular-data">{reservation.notebookNumber}</td>
                        <td>
                          <StatusBadge tone={statusTone(reservation.status)}>
                            {statusLabel(reservation.status)}
                          </StatusBadge>
                          {reservation.reason && <small className="table-note">{reservation.reason}</small>}
                        </td>
                        <td>
                          <StatusBadge tone={reservation.plusAvailable ? "success" : "neutral"}>
                            {reservation.plusAvailable ? "10 min extra" : "Sin compensación"}
                          </StatusBadge>
                        </td>
                        <td>
                          {reservation.status === "CONFIRMED" ? (
                            <button
                              type="button"
                              className="button-secondary"
                              disabled={busy}
                              onClick={() => setCancelTarget(reservation)}
                            >
                              Cancelar
                            </button>
                          ) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="student-discipline-title">
            <h2 id="student-discipline-title">Mis faltas y suspensiones</h2>
            {discipline ? (
              <>
                <div className="discipline-summary">
                  <div className="discipline-metric">
                    <span className="discipline-metric-label">Suspensión</span>
                    <StatusBadge tone={suspensionActive ? "danger" : "success"}>
                      {suspensionActive ? "Vigente" : "Sin suspensión"}
                    </StatusBadge>
                    {suspensionActive && discipline.suspendedUntil && (
                      <small className="discipline-metric-detail">
                        Hasta {formatDateTime(discipline.suspendedUntil)}
                      </small>
                    )}
                  </div>
                  <div className="discipline-metric">
                    <span className="discipline-metric-label">Compensación</span>
                    <StatusBadge tone={discipline.plusPending ? "success" : "neutral"}>
                      {discipline.plusPending ? "10 min disponibles" : "Sin compensación"}
                    </StatusBadge>
                  </div>
                  <div className="discipline-metric">
                    <span className="discipline-metric-label">Faltas activas</span>
                    <StatusBadge tone={activeFaultCount ? "danger" : "success"}>
                      {activeFaultCount
                        ? `${activeFaultCount} ${activeFaultCount === 1 ? "falta activa" : "faltas activas"}`
                        : "Sin faltas"}
                    </StatusBadge>
                  </div>
                </div>
                {discipline.faults.length > 0 && (
                  <ul className="fault-list">
                    {discipline.faults.map((fault) => (
                      <li key={fault.id}>
                        <span>{fault.type === "NO_SHOW" ? "No retiró" : fault.type === "LATE_CANCELLATION" ? "Cancelación tardía" : "Devolución tardía"}</span>
                        <span className="tabular-data">{formatDateTime(fault.occurredAt)}</span>
                        <StatusBadge tone={fault.active ? "danger" : "neutral"}>
                          {fault.active ? "Activa" : "Retirada"}
                        </StatusBadge>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p>No pudimos cargar tu estado disciplinario. Actualizá para intentarlo de nuevo.</p>
            )}
          </section>
        </>
      )}
      <Modal open={Boolean(cancelTarget)} title="Cancelar reserva" onClose={() => setCancelTarget(null)}>
        <p className="modal-copy">
          Si faltan menos de 10 minutos para el inicio, esta cancelación puede registrar una falta.
        </p>
        <div className="button-row">
          <button type="button" className="button-secondary" onClick={() => setCancelTarget(null)}>Volver</button>
          <button type="button" className="danger-button" onClick={() => cancelTarget && void handleCancel(cancelTarget)} disabled={busy}>
            Confirmar cancelación
          </button>
        </div>
      </Modal>
    </div>
  );
}
