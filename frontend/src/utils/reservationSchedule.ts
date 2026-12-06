import { dateTimeLocalToIso } from "./dateTime";

const TIME_ZONE = "America/Argentina/Buenos_Aires";
const MAX_HORIZON_MS = 168 * 60 * 60 * 1000;
const SLOT_MINUTES = 15;
const MAX_DURATION_MINUTES = 240;

const shifts = [
  { start: 7 * 60 + 45, end: 12 * 60 + 45 },
  { start: 13 * 60, end: 18 * 60 },
  { start: 18 * 60, end: 23 * 60 }
];

function isWeekendDateKey(dateKey: string): boolean {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false;
  }
  const weekday = date.getUTCDay();
  return weekday === 0 || weekday === 6;
}

export interface ReservationTimeOption {
  value: string;
  label: string;
}

export function dateKeyInArgentina(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value])
  );
  return `${values.year}-${values.month}-${values.day}`;
}

export function addCalendarDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days, 12)).toISOString().slice(0, 10);
}

export function formatReservationDate(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  const formatted = new Intl.DateTimeFormat("es-AR", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
  return formatted
    .replace(",", "")
    .split(" ")
    .map((part) => part.charAt(0).toLocaleUpperCase("es-AR") + part.slice(1))
    .join(" ");
}

export function formatCalendarMonth(monthKey: string): string {
  const date = new Date(`${monthKey}-01T12:00:00.000Z`);
  const formatted = new Intl.DateTimeFormat("es-AR", {
    timeZone: "UTC",
    month: "long",
    year: "numeric"
  }).format(date);
  return formatted.charAt(0).toLocaleUpperCase("es-AR") + formatted.slice(1);
}

export function formatReservationTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function formatReservationDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours} h ${remainingMinutes} min` : `${hours} h`;
}

export function getReservationDateBounds(now: Date): { minDate: string; maxDate: string } {
  return {
    minDate: dateKeyInArgentina(now),
    maxDate: dateKeyInArgentina(new Date(now.getTime() + MAX_HORIZON_MS))
  };
}

export function getAvailableReservationTimes(
  dateKey: string,
  durationMinutes: number,
  now: Date
): ReservationTimeOption[] {
  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes < SLOT_MINUTES ||
    durationMinutes > MAX_DURATION_MINUTES ||
    durationMinutes % SLOT_MINUTES !== 0 ||
    isWeekendDateKey(dateKey)
  ) {
    return [];
  }

  const nowMillis = now.getTime();
  const latestStart = nowMillis + (
    dateKey === dateKeyInArgentina(now) ? 5 * 60 * 1000 : MAX_HORIZON_MS
  );
  const options: ReservationTimeOption[] = [];

  for (const shift of shifts) {
    for (
      let start = shift.start;
      start + durationMinutes <= shift.end;
      start += SLOT_MINUTES
    ) {
      const value = formatReservationTime(start);
      let startMillis: number;
      try {
        startMillis = new Date(dateTimeLocalToIso(`${dateKey}T${value}`)).getTime();
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "Ese horario local no existe en la zona horaria del establecimiento."
        ) {
          continue;
        }
        throw error;
      }
      if (startMillis < nowMillis || startMillis > latestStart) continue;
      options.push({ value, label: value });
    }
  }

  return options;
}

export function getAllowedReservationDurations(startTime: string): number[] {
  const allDurations = Array.from(
    { length: MAX_DURATION_MINUTES / SLOT_MINUTES },
    (_, index) => (index + 1) * SLOT_MINUTES
  );
  if (!startTime) return allDurations;

  const [hour, minute] = startTime.split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return [];
  const start = hour * 60 + minute;
  const shift = shifts.find((item) => start >= item.start && start < item.end);
  if (!shift) return [];
  const latestDuration = Math.min(MAX_DURATION_MINUTES, shift.end - start);
  return allDurations.filter((duration) => duration <= latestDuration);
}

export function isReservationDateSelectable(
  dateKey: string,
  minDate: string,
  maxDate: string,
  now: Date
): boolean {
  return !isWeekendDateKey(dateKey) &&
    dateKey >= minDate &&
    dateKey <= maxDate &&
    getAvailableReservationTimes(dateKey, SLOT_MINUTES, now).length > 0;
}
