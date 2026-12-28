import { addDays, berlinDay, dayIndex, noon } from "../../date";
import type { RecurrenceInput, Schedule, SeriesScope } from "../../types";

/** Editable fields of a recurrence rule in the schedule form. */
export type RuleState = {
  frequency: RecurrenceInput["frequency"];
  interval: number;
  weekdays: number[];
  ordinals: number[];
  seriesEnd: "open" | "count" | "date";
  count: number;
  until: string;
};

const dayMs = 86400000;
const minuteMs = 60000;
const defaultCount = 4;

export function initialRule(existing?: RecurrenceInput | null): RuleState {
  let seriesEnd: RuleState["seriesEnd"] = "open";
  if (existing?.count !== undefined) seriesEnd = "count";
  else if (existing?.until) seriesEnd = "date";
  return {
    frequency: existing?.frequency ?? "weekly",
    interval: existing?.interval ?? 1,
    weekdays: [...(existing?.weekdays ?? [])],
    ordinals: [...(existing?.ordinals ?? [1])],
    seriesEnd,
    count: existing?.count ?? defaultCount,
    until: existing?.until ?? "",
  };
}

function ruleEnd(state: RuleState) {
  return {
    count: state.seriesEnd === "count" ? state.count : undefined,
    until: state.seriesEnd === "date" ? state.until : undefined,
  };
}

/** Compares the editable rule fields, to send a rule only when it changed. */
export function ruleFingerprint(state: RuleState) {
  return JSON.stringify({
    frequency: state.frequency,
    interval: state.interval,
    weekdays: state.weekdays,
    ordinals: state.frequency === "monthly" ? state.ordinals : undefined,
    ...ruleEnd(state),
  });
}

/**
 * Builds the recurrence rule from the form. When all occurrences move, the
 * series start shifts by the same number of days as the edited occurrence.
 */
export function buildRule(
  state: RuleState,
  times: { starts: string; startsAt: string; endsAt: string },
  series?: {
    item: Pick<Schedule, "startsAt">;
    rule: RecurrenceInput;
    scope: SeriesScope;
  },
): RecurrenceInput {
  const startDate = times.starts.slice(0, 10);
  const shifted =
    series?.scope === "all"
      ? addDays(
          series.rule.startDate,
          Math.round(
            (+noon(startDate) - +noon(berlinDay(series.item.startsAt))) / dayMs,
          ),
        )
      : startDate;
  return {
    frequency: state.frequency,
    interval: state.interval,
    weekdays: state.weekdays.length
      ? state.weekdays
      : [dayIndex(startDate) + 1],
    ordinals: state.frequency === "monthly" ? state.ordinals : undefined,
    startDate: shifted,
    localTime: times.starts.slice(11, 16),
    durationMinutes:
      (+new Date(times.endsAt) - +new Date(times.startsAt)) / minuteMs,
    ...ruleEnd(state),
  };
}
