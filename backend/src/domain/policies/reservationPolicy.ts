import { AppError } from "../errors/appError.js";
import { COURSES, type ReservationInput } from "../entities/resources.js";

const TIME_ZONE = "America/Argentina/Buenos_Aires";
const FIFTEEN_MINUTES = 15 * 60 * 1000;
const IMMEDIATE_START_WINDOW = 5 * 60 * 1000;
const MAX_HORIZON = 168 * 60 * 60 * 1000;
const LOCALE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

interface LocalParts {
  date: string;
  minuteOfDay: number;
}

function localParts(value: Date): LocalParts {
  const parts = LOCALE_FORMATTER.formatToParts(value);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values.get("year")}-${values.get("month")}-${values.get("day")}`,
    minuteOfDay: Number(values.get("hour")) * 60 + Number(values.get("minute"))
  };
}

function isWeekendDateKey(dateKey: string): boolean {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

function invalid(code: string, message: string): never {
  throw new AppError(400, code, message);
}

export interface LocalShiftBounds {
  startMinute: number;
  endMinute: number;
}

export function getLocalShiftBounds(value: Date): LocalShiftBounds | null {
  const parts = localParts(value);
  const minute = parts.minuteOfDay;
  const shifts: LocalShiftBounds[] = [
    { startMinute: 7 * 60 + 45, endMinute: 12 * 60 + 45 },
    { startMinute: 13 * 60, endMinute: 18 * 60 },
    { startMinute: 18 * 60, endMinute: 23 * 60 }
  ];
  return shifts.find((shift) => minute >= shift.startMinute && minute <= shift.endMinute) ?? null;
}

export function isConsecutiveTurnTransition(first: { startAt: Date; endAt: Date }, second: { startAt: Date; endAt: Date }): boolean {
  const firstEnd = localParts(first.endAt);
  const secondStart = localParts(second.startAt);
  if (firstEnd.date !== secondStart.date) return false;

  const consecutiveBoundaries = [
    [7 * 60 + 45, 12 * 60 + 45, 13 * 60, 18 * 60],
    [13 * 60, 18 * 60, 18 * 60, 23 * 60]
  ];
  return consecutiveBoundaries.some(([, morningEnd, nextStart]) =>
    firstEnd.minuteOfDay === morningEnd &&
    secondStart.minuteOfDay === nextStart
  );
}

export function validateProfile(firstName: unknown, lastName: unknown, course: unknown): {
  firstName: string;
  lastName: string;
  course: string;
} {
  if (
    typeof firstName !== "string" ||
    firstName.trim().length === 0 ||
    typeof lastName !== "string" ||
    lastName.trim().length === 0
  ) {
    invalid("INVALID_PROFILE", "El nombre y el apellido son obligatorios.");
  }
  if (typeof course !== "string" || !COURSES.includes(course as (typeof COURSES)[number])) {
    invalid("INVALID_COURSE", "El curso debe pertenecer al catálogo aprobado.");
  }
  return { firstName, lastName, course };
}

function parseStartAt(value: unknown): Date {
  if (typeof value !== "string") {
    invalid("INVALID_RESERVATION", "startAt debe ser una fecha ISO 8601 con zona horaria.");
  }
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|([+-])(\d{2}):(\d{2}))$/i
  );
  if (!match) {
    invalid("INVALID_RESERVATION", "startAt debe ser una fecha ISO 8601 con zona horaria.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "0");
  const offsetHour = Number(match[10] ?? "0");
  const offsetMinute = Number(match[11] ?? "0");
  const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth[month - 1] ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 14 ||
    offsetMinute > 59 ||
    (offsetHour === 14 && offsetMinute !== 0)
  ) {
    invalid("INVALID_RESERVATION", "startAt no representa una fecha ISO 8601 válida.");
  }
  const result = new Date(value);
  if (Number.isNaN(result.getTime())) {
    invalid("INVALID_RESERVATION", "startAt no representa una fecha válida.");
  }
  return result;
}

function validateShift(start: Date, end: Date): void {
  const startParts = localParts(start);
  const endParts = localParts(end);
  if (startParts.date !== endParts.date) {
    invalid("OUTSIDE_ALLOWED_HOURS", "La reserva debe finalizar dentro del mismo día y turno.");
  }

  const shifts = [
    { start: 7 * 60 + 45, end: 12 * 60 + 45 },
    { start: 13 * 60, end: 18 * 60 },
    { start: 18 * 60, end: 23 * 60 }
  ];
  if (!shifts.some((shift) =>
    startParts.minuteOfDay >= shift.start &&
    startParts.minuteOfDay < shift.end &&
    endParts.minuteOfDay <= shift.end &&
    (endParts.minuteOfDay > startParts.minuteOfDay || end.getTime() > start.getTime())
  )) {
    invalid("OUTSIDE_ALLOWED_HOURS", "La reserva debe quedar dentro de un turno habilitado.");
  }
}

export function validateReservationInput(input: ReservationInput, now: Date): {
  startAt: Date;
  endAt: Date;
  durationMinutes: number;
} {
  if (
    typeof input.durationMinutes !== "number" ||
    !Number.isInteger(input.durationMinutes) ||
    input.durationMinutes < 15 ||
    input.durationMinutes > 240 ||
    input.durationMinutes % 15 !== 0
  ) {
    invalid("INVALID_DURATION", "La duración debe ser múltiplo de 15 minutos, entre 15 y 240.");
  }

  const startAt = parseStartAt(input.startAt);
  const startMillis = startAt.getTime();
  const nowMillis = now.getTime();
  if (startMillis % 60000 !== 0) {
    invalid("INVALID_RESERVATION", "El inicio debe tener precisión de minutos.");
  }

  const localStart = localParts(startAt);
  if (isWeekendDateKey(localStart.date)) {
    invalid("WEEKEND_NOT_ALLOWED", "No se pueden reservar notebooks los sábados ni los domingos.");
  }
  if (localStart.minuteOfDay % 15 !== 0) {
    invalid("INVALID_SLOT", "El inicio debe respetar intervalos de 15 minutos en hora local.");
  }

  const isToday = localStart.date === localParts(now).date;
  if (
    startMillis < nowMillis ||
    (isToday && startMillis > nowMillis + IMMEDIATE_START_WINDOW) ||
    startMillis > nowMillis + MAX_HORIZON
  ) {
    invalid(
      "INVALID_START_TIME",
      "Para hoy, el inicio debe ser desde ahora hasta cinco minutos; para fechas posteriores, dentro de 168 horas."
    );
  }
  const endAt = new Date(startMillis + input.durationMinutes * 60000);
  validateShift(startAt, endAt);
  return { startAt, endAt, durationMinutes: input.durationMinutes };
}

export function reservationDeadline(startAt: Date, endAt: Date): Date {
  return new Date(startAt.getTime() + (endAt.getTime() - startAt.getTime() === FIFTEEN_MINUTES
    ? FIFTEEN_MINUTES
    : 20 * 60 * 1000));
}

export function isNoShowDue(startAt: Date, endAt: Date, now: Date): boolean {
  return now.getTime() >= reservationDeadline(startAt, endAt).getTime();
}

export function lateCancellationIsFault(startAt: Date, now: Date): boolean {
  return now.getTime() > startAt.getTime() - 10 * 60 * 1000;
}

export function lateReturnIsFault(endAt: Date, returnedAt: Date, plusActivated = false): boolean {
  const graceMinutes = plusActivated ? 15 : 5;
  return returnedAt.getTime() > endAt.getTime() + graceMinutes * 60 * 1000;
}
