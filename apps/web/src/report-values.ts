import { formatMoney, formatNumber } from "./date";
import { i18n } from "./i18n";
import type { ReportMetric } from "./types";

/** A number with its unit, or the sign for an unknown one. */
export function shownValue(
  { unit }: Pick<ReportMetric, "unit">,
  value: number | null,
) {
  if (value === null) return i18n.global.t("reports.unknown");
  return unit === "EURO" ? formatMoney(value) : formatNumber(value);
}
