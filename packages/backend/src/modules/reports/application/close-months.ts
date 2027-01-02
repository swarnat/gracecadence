import {
  metricSources,
  type MetricKey,
  type MetricSourceKey,
} from "@gemeinde/contracts/reports";
import { keysOf } from "@gemeinde/foundation";
import { monthsToClose } from "../domain/closing.js";
import { monthOf } from "../domain/months.js";
import type { Count, MetricSources } from "./sources.js";

/** The numbers of one source for a month. */
export type MonthCounts = Partial<Record<MetricKey, Count[]>>;

type ClosingPort = {
  today(): string;
  sources: MetricSources;
  /** Names of the months that the source has closed. */
  closedMonths(source: MetricSourceKey): Promise<string[]>;
  close(
    month: string,
    source: MetricSourceKey,
    counts: MonthCounts,
  ): Promise<void>;
};

/**
 * Stores the numbers of finished months as plain totals, so that deleting a
 * person later does not change them. Running it again closes only what is
 * still missing. One write transaction per month and source.
 */
export async function closeMonths(port: ClosingPort) {
  const today = port.today();
  for (const source of keysOf(metricSources)) {
    const closed = new Set(await port.closedMonths(source));
    for (const month of monthsToClose(metricSources[source], today))
      if (!closed.has(month))
        await port.close(
          month,
          source,
          await port.sources[source](monthOf(month)),
        );
  }
}
