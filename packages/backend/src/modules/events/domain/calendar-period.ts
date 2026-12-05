import { UseCaseError } from "@gemeinde/foundation";

export function calendarPeriod(query: { from: string; to: string }) {
  const from = new Date(query.from);
  const to = new Date(query.to);
  const duration = +to - +from;
  if (!(duration > 0 && duration <= 93 * 24 * 60 * 60 * 1000))
    throw new UseCaseError(
      "invalid",
      "Wähle einen Zeitraum von höchstens 93 Tagen.",
    );
  return { from, to };
}
