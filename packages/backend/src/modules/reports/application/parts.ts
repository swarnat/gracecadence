import type { MetricSplit, ReportMetric } from "@gemeinde/contracts/reports";
import type { Count } from "./sources.js";

/** What every number of a report is built from. */
export type ReportFrame = {
  months: string[];
  /** The same months one year earlier. */
  yearBefore: string[];
  /** The visible columns; null stands for records without a campus. */
  campuses: { id: string | null; name: string }[];
  /** The names of what numbers are split by. */
  names: Record<MetricSplit, ReadonlyMap<string, string>>;
};

/** Names records that lack what a number is split by. */
const noPart = "Ohne Angabe";

/** Adds amounts to the cent, without the errors of binary fractions. */
export const sum = (counts: readonly { value: number }[]) =>
  Math.round(counts.reduce((total, { value }) => total + value * 100, 0)) / 100;

export function partsOf(
  counts: Count[],
  names: ReadonlyMap<string, string>,
): ReportMetric["parts"] {
  const parts = new Map<string, number>();
  for (const { partId, value } of counts) {
    const name = (partId && names.get(partId)) ?? noPart;
    parts.set(name, sum([{ value: parts.get(name) ?? 0 }, { value }]));
  }
  return [...parts]
    .map(([name, value]) => ({ name, value }))
    .sort((left, right) => left.name.localeCompare(right.name, "de"));
}
