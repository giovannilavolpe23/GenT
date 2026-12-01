export type StatusTone = "success" | "warning" | "danger" | "neutral";

interface StatusBadgeProps {
  tone: StatusTone;
  children: string;
}

export default function StatusBadge({ tone, children }: StatusBadgeProps) {
  return (
    <span className={`status-badge status-${tone}`}>
      <span className="status-dot" aria-hidden="true" />
      {children}
    </span>
  );
}
