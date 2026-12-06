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
import {
  dateKeyInArgentina,
  formatReservationDate,
  formatReservationDuration,
  formatReservationTime,
  getAllowedReservationDurations,
  getAvailableReservationTimes,
  getReservationDateBounds,
  isReservationDateSelectable
} from "../../utils/reservationSchedule";
import {
  faultTypeLabel,
  plusStatusLabel,
  reservationReasonLabel,
  reservationStatusLabel,
  reservationStatusTone
} from "../../utils/labels";
import Dropdown from "../../components/Dropdown";
import CalendarDatePicker from "../../components/CalendarDatePicker";
import Modal from "../../components/Modal";
import StatusBadge from "../../components/StatusBadge";
import Toast, { type ToastMessage } from "../../components/Toast";

interface StudentDashboardProps {
  token: string;
  onUnauthorized: () => void;
  openProfileSignal: number;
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
  const [startDate, setStartDate] = useState(() => dateKeyInArgentina(new Date()));
  const [startTime, setStartTime] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [dataLoadError, setDataLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Reservation | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const suspensionActive = Boolean(
    discipline?.suspendedUntil && new Date(discipline.suspendedUntil) > new Date()
  );
  const activeFaultCount = discipline?.faults.filter((fault) => fault.active).length ?? 0;
  const hasPendingPlus = Boolean(discipline?.plusPending);
  const dateBounds = getReservationDateBounds(currentTime);
  const startOptions = getAvailableReservationTimes(startDate, durationMinutes, currentTime);
  const durationOptions = getAllowedReservationDurations(startTime);
  const startMinute = startTime
    ? Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5))
    : null;
  const cancelWillBeFault = Boolean(
    cancelTarget && currentTime.getTime() > new Date(cancelTarget.startAt).getTime() - 10 * 60 * 1000
  );

  function showToast(kind: ToastMessage["kind"], message: string) {
    setToast({ id: Date.now(), kind, message });
  }

  useEffect(() => {
    if (openProfileSignal > 0) setProfileOpen(true);
  }, [openProfileSignal]);

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (startDate < dateBounds.minDate || startDate > dateBounds.maxDate) {
      setStartDate(dateBounds.minDate);
      setStartTime("");
    }
  }, [dateBounds.maxDate, dateBounds.minDate, startDate]);

  useEffect(() => {
    if (startOptions.some((option) => option.value === startTime)) return;
    setStartTime(startOptions[0]?.value ?? "");
  }, [currentTime, durationMinutes, startDate, startTime]);

  const reload = useCallback(async () => {
    setLoading(true);
    setDataLoadError(false);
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
      setDataLoadError(true);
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
    if (!startDate || !startTime) {
      const message = "Elegí una fecha y un horario disponibles.";
      setError(message);
      showToast("error", message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await createReservation(
        token,
        dateTimeLocalToIso(`${startDate}T${startTime}`),
        durationMinutes
      );
      showToast("success", `Reserva confirmada. Notebook ${created.notebookNumber}.`);
      setStartTime("");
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
      ) : dataLoadError ? (
        <section className="panel" aria-labelledby="student-load-error-title">
          <h1 id="student-load-error-title">No pudimos cargar tus datos</h1>
          <p className="message message-error" role="alert">
            Actualizá para volver a intentarlo.
          </p>
          <button type="button" onClick={() => void reload()}>Actualizar</button>
        </section>
      ) : (
        <>
          <header className="workspace-heading">
            <div>
              <h1>Mi espacio</h1>
              <p>Reservá notebooks y consultá tus reservas, faltas y suspensiones.</p>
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
              <CalendarDatePicker
                value={startDate}
                minDate={dateBounds.minDate}
                maxDate={dateBounds.maxDate}
                isDateDisabled={(date) =>
                  !isReservationDateSelectable(date, dateBounds.minDate, dateBounds.maxDate, currentTime)
                }
                onChange={(date) => {
                  setStartDate(date);
                  setStartTime("");
                }}
                disabled={!profile || busy}
              />
              <Dropdown
                label="Hora de inicio"
                value={startTime}
                placeholder={startOptions.length ? "Seleccioná un horario" : "No hay horarios disponibles"}
                options={startOptions}
                onChange={setStartTime}
                disabled={!profile || busy || startOptions.length === 0}
                monospaced
              />
              <Dropdown
                label="Duración"
                value={durationMinutes}
                options={durationOptions.map((minutes) => ({
                  value: String(minutes),
                  label: formatReservationDuration(minutes)
                }))}
                onChange={(value) => setDurationMinutes(Number(value))}
                disabled={!profile || busy}
              />
              <p className="reservation-summary form-note" role="status">
                {startTime && startMinute !== null
                  ? `Vas a reservar el ${formatReservationDate(startDate)}, de ${startTime} a ${formatReservationTime(startMinute + durationMinutes)} (${formatReservationDuration(durationMinutes)}).`
                  : "No hay horarios para esta fecha y duración. Probá con otra fecha o duración."}
              </p>
              {suspensionActive && discipline?.suspendedUntil && (
                <p className="message message-error" role="alert">
                  No podés generar nuevas reservas hasta que venza tu suspensión ({formatDateTime(discipline.suspendedUntil)}).
                </p>
              )}
              <button type="submit" disabled={!profile || busy || !startTime || suspensionActive}>
                {busy ? "Procesando…" : suspensionActive ? "Suspensión vigente" : "Solicitar reserva"}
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
                {reservations.some((reservation) => reservation.plusAvailable) && (
                  <p className="field-help">
                    El plus de 10 minutos requiere activación del encargado al entregar la notebook; no se aplica automáticamente.
                  </p>
                )}
                <table>
                  <thead>
                    <tr><th>Inicio</th><th>Fin</th><th>Notebook</th><th>Estado</th><th>Plus pendiente</th><th>Acción</th></tr>
                  </thead>
                  <tbody>
                    {reservations.map((reservation) => (
                      <tr key={reservation.id}>
                        <td className="tabular-data">{formatDateTime(reservation.startAt)}</td>
                        <td className="tabular-data">{formatDateTime(reservation.endAt)}</td>
                        <td className="tabular-data">{reservation.notebookNumber}</td>
                        <td>
                          <StatusBadge tone={reservationStatusTone(reservation.status)}>
                            {reservationStatusLabel(reservation.status)}
                          </StatusBadge>
                          {reservation.reason && (
                            <small className="table-note">
                              {reservationReasonLabel(reservation.reason)}
                            </small>
                          )}
                        </td>
                        <td>
                          <StatusBadge tone={reservation.plusAvailable ? "success" : "neutral"}>
                            {plusStatusLabel(reservation.plusAvailable)}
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
                    <span className="discipline-metric-label">Plus de 10 minutos</span>
                    <StatusBadge tone={discipline.plusPending ? "success" : "neutral"}>
                      {plusStatusLabel(discipline.plusPending)}
                    </StatusBadge>
                    {hasPendingPlus && (
                      <small className="discipline-metric-detail">
                        El encargado debe activarlo al entregar la notebook; no se aplica automáticamente.
                      </small>
                    )}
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
                        <span>{faultTypeLabel(fault.type)}</span>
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
              <p>No pudimos cargar tus faltas y suspensiones. Actualizá para intentarlo de nuevo.</p>
            )}
          </section>
        </>
      )}
      <Modal open={Boolean(cancelTarget)} title="Cancelar reserva" onClose={() => setCancelTarget(null)}>
        <p className="modal-copy">
          Cancelar exactamente 10 minutos antes del inicio o con más anticipación no suma una falta.
          Si cancelás con menos de 10 minutos de anticipación, o después del inicio y antes de recibir
          la notebook, sí se registra una falta.
        </p>
        {cancelTarget && (
          <p className={cancelWillBeFault ? "message message-error" : "message message-info"} role="alert">
            {cancelWillBeFault
              ? "Esta reserva ya está dentro de los 10 minutos previos al inicio o ya comenzó: cancelarla ahora registra una falta."
              : "Cancelás con más de 10 minutos de anticipación: esta cancelación no registra una falta."}
          </p>
        )}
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
