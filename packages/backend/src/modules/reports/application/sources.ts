import type { MetricsOf, MetricSourceKey } from "@gemeinde/contracts/reports";
import type { Month } from "../domain/months.js";

/** A number for one campus and, if the metric is split, one part. */
export type Count = {
  /** Null for records without a campus. */
  campusId: string | null;
  /** The event group, group type or status; null for the rest. */
  partId?: string | null;
  value: number;
};

/**
 * Counts the metrics of one source in a month. Every metric of the source is
 * required, so a new one cannot be forgotten. The module that owns the
 * records implements it.
 */
export type MetricSource<Key extends MetricSourceKey = MetricSourceKey> = (
  month: Month,
) => Promise<Record<MetricsOf<Key>, Count[]>>;
export type MetricSources = {
  [Key in MetricSourceKey]: MetricSource<Key>;
};

/** Sums up records that belong to the same campus and part. */
export function tally(
  entries: Iterable<{ campusId: string | null; partId?: string | null }>,
): Count[] {
  const counts = new Map<string, Count>();
  for (const { campusId, partId } of entries) {
    const key = JSON.stringify([campusId, partId]);
    const count = counts.get(key) ?? { campusId, partId, value: 0 };
    count.value += 1;
    counts.set(key, count);
  }
  return [...counts.values()];
}
