import type { ReportMetric } from "@gemeinde/contracts/reports";
import { monthOf } from "../domain/months.js";
import { partsOf, sum, type ReportFrame } from "./parts.js";
import type { Fact, FactSeries, FactSource } from "./sources.js";

type Recorded = Fact & { value: number };
const recorded = (facts: Fact[]) =>
  facts.filter((fact): fact is Recorded => fact.value !== null);
/** Unknown instead of 0 as long as nobody entered a number. */
const total = (facts: Fact[]) => {
  const known = recorded(facts);
  return known.length ? sum(known) : null;
};

/** The numbers that people entered for events and offers, always up to date. */
export async function factMetrics(
  { months, yearBefore, campuses, names }: ReportFrame,
  port: { today(): string; facts: FactSource[] },
) {
  const visible = new Set(campuses.map(({ id }) => id));
  const series = new Map<string, FactSeries>();
  const byMonth = new Map<string, Fact[]>();
  for (const month of [...yearBefore, ...months])
    for (const source of port.facts)
      for (const entry of await source(monthOf(month))) {
        series.set(entry.key, entry);
        byMonth.set(
          month + entry.key,
          entry.facts.filter(({ campusId }) => visible.has(campusId)),
        );
      }
  const currentMonth = port.today().slice(0, 7);
  const isOpen = months.some((month) => month >= currentMonth);
  return [...series.values()].map((entry): ReportMetric => {
    const { key, section, label, rule, unit, split } = entry;
    const of = (wanted: string[]) =>
      wanted.map((month) => byMonth.get(month + key) ?? []);
    const facts = of(months).flat();
    const known = recorded(facts);
    return {
      key,
      section,
      label,
      rule,
      unit,
      provisional: isOpen || known.length < facts.length,
      total: total(facts),
      average: known.length
        ? sum([{ value: sum(known) / known.length }])
        : null,
      recorded: { count: known.length, expected: facts.length },
      previous: total(of(yearBefore).flat()),
      months: of(months).map(total),
      campuses: campuses.map(({ id }) =>
        total(facts.filter(({ campusId }) => campusId === id)),
      ),
      parts: split ? partsOf(known, names[split]) : [],
    };
  });
}
