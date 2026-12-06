import { useEffect, useId, useRef, useState } from "react";

export interface DropdownOption {
  value: string;
  label: string;
}

interface DropdownProps {
  value: string | number;
  options: DropdownOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  label: string;
  monospaced?: boolean;
}

export default function Dropdown({
  value,
  options,
  onChange,
  disabled,
  required,
  placeholder,
  label,
  monospaced
}: DropdownProps) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const normalizedValue = String(value);
  const selected = options.find((option) => option.value === normalizedValue);
  const selectedIndex = options.findIndex((option) => option.value === normalizedValue);
  const listboxId = `${id}-listbox`;

  useEffect(() => {
    function handlePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointer);
    return () => document.removeEventListener("pointerdown", handlePointer);
  }, []);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    document.getElementById(`${id}-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, id, open]);

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled || options.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(
          selectedIndex >= 0
            ? selectedIndex
            : event.key === "ArrowDown" ? 0 : options.length - 1
        );
        return;
      }
      setActiveIndex((current) => {
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const startingIndex = current < 0
          ? (event.key === "ArrowDown" ? -1 : 0)
          : current;
        return (startingIndex + direction + options.length) % options.length;
      });
      return;
    }
    if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === "End" && open) {
      event.preventDefault();
      setActiveIndex(options.length - 1);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(activeIndex >= 0 ? activeIndex : selectedIndex);
      else {
        setOpen(true);
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
      }
      return;
    }
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key === "Tab") setOpen(false);
  }

  return (
    <div className={`dropdown${monospaced ? " dropdown-monospace" : ""}`} ref={rootRef}>
      <span className="dropdown-label" id={`${id}-label`}>{label}</span>
      <button
        type="button"
        className="dropdown-trigger"
        id={id}
        aria-labelledby={`${id}-label ${id}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
        aria-required={required || undefined}
        disabled={disabled}
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            setOpen(true);
            setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
          }
        }}
        onKeyDown={handleKeyDown}
      >
        <span>{selected?.label ?? placeholder ?? "Seleccionar"}</span>
        <span className="dropdown-chevron" aria-hidden="true">
          <svg viewBox="0 0 20 20" focusable="false">
            <path d="m5 7.5 5 5 5-5" />
          </svg>
        </span>
      </button>
      {open && (
        <div className="dropdown-menu" id={listboxId} role="listbox" aria-labelledby={`${id}-label`}>
          {options.map((option, index) => (
            <div
              id={`${id}-option-${index}`}
              role="option"
              aria-selected={option.value === normalizedValue}
              className={index === activeIndex ? "dropdown-option is-active" : "dropdown-option"}
              key={option.value}
              onMouseMove={() => setActiveIndex(index)}
              onClick={() => choose(index)}
            >
              {option.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
