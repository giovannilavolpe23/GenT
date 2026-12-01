const FIRST_AND_SECOND_SUSPENSION_HOURS = 168;
const THIRD_SUSPENSION_HOURS = 504;

export function calculateSuspensionEnd(faults: readonly { occurredAt: Date }[]): Date | null {
  const orderedFaults = [...faults].sort(
    (left, right) => left.occurredAt.getTime() - right.occurredAt.getTime()
  );
  let latestEnd: Date | null = null;

  orderedFaults.forEach((fault, index) => {
    const hours = index % 3 === 2
      ? THIRD_SUSPENSION_HOURS
      : FIRST_AND_SECOND_SUSPENSION_HOURS;
    const end = new Date(fault.occurredAt.getTime() + hours * 60 * 60 * 1000);
    if (!latestEnd || end.getTime() > latestEnd.getTime()) latestEnd = end;
  });

  return latestEnd;
}
