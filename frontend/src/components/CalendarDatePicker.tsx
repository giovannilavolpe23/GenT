import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { formatCalendarMonth, formatReservationDate } from "../utils/reservationSchedule";

interface CalendarDatePickerProps {
  value: string;
  minDate: string;
  maxDate: string;
  isDateDisabled: (dateKey: string) => boolean;
  onChange: (dateKey: string) => void;
  disabled?: boolean;
}

const weekdays = ["L", "M", "X", "J", "V", "S", "D"];

function shiftMonth(monthKey: string, offset: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

function dateKeyForDay(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month, day, 12)).toISOString().slice(0, 10);
}

export default function CalendarDatePicker({
  value,
  minDate,
  maxDate,
  isDateDisabled,
  onChange,
  disabled
}: CalendarDatePickerProps) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(value.slice(0, 7));
  const [year, month] = visibleMonth.split("-").map(Number);
  const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const firstDayOffset = (firstDay + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const previousMonth = shiftMonth(visibleMonth, -1);
  const nextMonth = shiftMonth(visibleMonth, 1);
  const canGoBack = previousMonth >= minDate.slice(0, 7);
  const canGoForward = nextMonth <= maxDate.slice(0, 7);

  useEffect(() => {
    if (!open) return;
    function handlePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointer);
    return () => document.removeEventListener("pointerdown", handlePointer);
  }, [open]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    setOpen(false);
    triggerRef.current?.focus();
  }

  function toggleCalendar() {
    if (disabled) return;
    setVisibleMonth(value.slice(0, 7));
    setOpen((current) => !current);
  }

  const cells = Array.from({ length: 42 }, (_, index) => {
    const day = index - firstDayOffset + 1;
    if (day < 1 || day > daysInMonth) return null;
    const dateKey = dateKeyForDay(year, month - 1, day);
    return {
      day,
      dateKey,
      unavailable: dateKey < minDate || dateKey > maxDate || isDateDisabled(dateKey)
    };
  });

  return (
    <div className="dropdown date-picker" ref={rootRef} onKeyDown={handleKeyDown}>
      <span className="dropdown-label" id={`${id}-label`}>Fecha</span>
      <button
        ref={triggerRef}
        type="button"
        className="dropdown-trigger date-trigger"
        id={id}
        aria-labelledby={`${id}-label ${id}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-calendar` : undefined}
        disabled={disabled}
        onClick={toggleCalendar}
      >
        <span>{formatReservationDate(value)}</span>
        <svg className="calendar-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <rect x="3" y="5" width="14" height="12" rx="2" />
          <path d="M6 3v4m8-4v4M3 9h14" />
        </svg>
      </button>
      {open && (
        <div
          className="calendar-popover"
          id={`${id}-calendar`}
          role="dialog"
          aria-labelledby={`${id}-month`}
        >
          <div className="calendar-header">
            <strong id={`${id}-month`}>{formatCalendarMonth(visibleMonth)}</strong>
            <div className="calendar-navigation">
              <button
                type="button"
                className="calendar-nav-button"
                aria-label="Mes anterior"
                disabled={!canGoBack}
                onClick={() => setVisibleMonth(previousMonth)}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                  <path d="m12 4-6 6 6 6" />
                </svg>
              </button>
              <button
                type="button"
                className="calendar-nav-button"
                aria-label="Mes siguiente"
                disabled={!canGoForward}
                onClick={() => setVisibleMonth(nextMonth)}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                  <path d="m8 4 6 6-6 6" />
                </svg>
              </button>
            </div>
          </div>
          <div className="calendar-weekdays" aria-hidden="true">
            {weekdays.map((weekday) => <span key={weekday}>{weekday}</span>)}
          </div>
          <div className="calendar-days">
            {cells.map((cell, index) => cell ? (
              <button
                type="button"
                key={cell.dateKey}
                className={`calendar-day${cell.dateKey === value ? " is-selected" : ""}`}
                aria-label={formatReservationDate(cell.dateKey)}
                aria-pressed={cell.dateKey === value}
                aria-current={cell.dateKey === minDate ? "date" : undefined}
                disabled={cell.unavailable}
                onClick={() => {
                  onChange(cell.dateKey);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                {cell.day}
              </button>
            ) : (
              <span className="calendar-empty" key={`empty-${visibleMonth}-${index}`} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
