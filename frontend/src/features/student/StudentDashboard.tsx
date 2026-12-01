import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HttpError } from "../../services/authApi";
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

interface StudentDashboardProps {
  token: string;
  onUnauthorized: () => void;
}

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : "Ocurrió un error inesperado.";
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

export default function StudentDashboard({
  token,
  onUnauthorized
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
  const [notice, setNotice] = useState("");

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
      setError(messageFrom(requestError));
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
    setNotice("");
    try {
      const saved = await saveProfile(token, { firstName, lastName, course });
      setProfile(saved);
      setNotice("Perfil guardado.");
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) {
        onUnauthorized();
      } else {
        setError(messageFrom(requestError));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateReservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await createReservation(
        token,
        dateTimeLocalToIso(startAt),
        durationMinutes
      );
      setNotice(`Reserva confirmada. Te corresponde la notebook ${created.notebookNumber}.`);
      setStartAt("");
      await reload();
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) {
        onUnauthorized();
      } else {
        setError(messageFrom(requestError));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(reservation: Reservation) {
    const lateNotice =
      " Si faltan menos de 10 minutos para el inicio, la cancelación cuenta como una falta.";
    if (!window.confirm(`¿Cancelar esta reserva?${lateNotice}`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await cancelReservation(token, reservation.id);
      setNotice("Reserva cancelada.");
      await reload();
    } catch (requestError) {
      if (requestError instanceof HttpError && requestError.status === 401) {
        onUnauthorized();
      } else {
        setError(messageFrom(requestError));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dashboard">
      {error && <p className="message message-error" role="alert">{error}</p>}
      {notice && <p className="message message-success" role="status">{notice}</p>}
      {loading ? (
        <p role="status">Cargando tus datos…</p>
      ) : (
        <>
          <section className="panel" aria-labelledby="student-profile-title">
            <h2 id="student-profile-title">Mi perfil</h2>
            <p>Completá el perfil para poder reservar una notebook.</p>
            <form className="form-grid" onSubmit={handleSaveProfile}>
              <label>
                Nombre
                <input required value={firstName} onChange={(event) => setFirstName(event.target.value)} />
              </label>
              <label>
                Apellido
                <input required value={lastName} onChange={(event) => setLastName(event.target.value)} />
              </label>
              <label>
                Curso
                <select required value={course} onChange={(event) => setCourse(event.target.value)}>
                  <option value="">Seleccioná tu curso</option>
                  {courses.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <button type="submit" disabled={busy}>{busy ? "Guardando…" : "Guardar perfil"}</button>
            </form>
            {profile && <p className="field-help">El perfil está guardado y se puede actualizar.</p>}
          </section>

          <section className="panel" aria-labelledby="student-reservation-create-title">
            <h2 id="student-reservation-create-title">Reservar notebook</h2>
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
              <label>
                Duración
                <select
                  value={durationMinutes}
                  onChange={(event) => setDurationMinutes(Number(event.target.value))}
                  disabled={!profile || busy}
                >
                  {Array.from({ length: 16 }, (_, index) => (index + 1) * 15).map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {minutes < 60 ? `${minutes} minutos` : `${minutes / 60} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`}
                    </option>
                  ))}
                </select>
              </label>
              <p className="field-help form-note">
                El servidor valida horarios, disponibilidad, duración y anticipación.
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
              <p>Todavía no tenés reservas.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr><th>Inicio</th><th>Fin</th><th>Notebook</th><th>Estado</th><th>Compensación</th><th>Acción</th></tr>
                  </thead>
                  <tbody>
                    {reservations.map((reservation) => (
                      <tr key={reservation.id}>
                        <td>{formatDateTime(reservation.startAt)}</td>
                        <td>{formatDateTime(reservation.endAt)}</td>
                        <td>{reservation.notebookNumber}</td>
                        <td>
                          {statusLabel(reservation.status)}
                          {reservation.reason && <small className="table-note">{reservation.reason}</small>}
                        </td>
                        <td>{reservation.plusAvailable ? "Plus de 10 min pendiente" : "—"}</td>
                        <td>
                          {reservation.status === "CONFIRMED" ? (
                            <button
                              type="button"
                              className="button-secondary"
                              disabled={busy}
                              onClick={() => void handleCancel(reservation)}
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
            {discipline?.suspendedUntil && new Date(discipline.suspendedUntil) > new Date() ? (
              <p className="message message-info">Suspensión vigente hasta {formatDateTime(discipline.suspendedUntil)}.</p>
            ) : (
              <p>No tenés una suspensión vigente.</p>
            )}
            <p>Plus pendiente: <strong>{discipline?.plusPending ? "Sí" : "No"}</strong></p>
            {!discipline?.faults.length ? (
              <p>No hay faltas registradas.</p>
            ) : (
              <ul className="fault-list">
                {discipline.faults.map((fault) => (
                  <li key={fault.id}>
                    <span>{fault.type === "NO_SHOW" ? "No retiró" : fault.type === "LATE_CANCELLATION" ? "Cancelación tardía" : "Devolución tardía"}</span>
                    <span>{formatDateTime(fault.occurredAt)}</span>
                    <span>{fault.active ? "Activa" : "Retirada"}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
