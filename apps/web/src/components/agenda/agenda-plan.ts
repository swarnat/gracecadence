import {
  computed,
  inject,
  provide,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from "vue";
import { useI18n } from "vue-i18n";
import type { AgendaItem, AgendaResult } from "../../types";

export type Preset = AgendaResult["blocks"][number];
export type AgendaSong = NonNullable<AgendaItem["song"]>;
type Arrangement = AgendaResult["arrangements"][number];

const responsibilityKinds = ["service", "team"] as const;
const maxDuration = 720;

/** Select value for the responsibility of a point: "service:<id>", "team:<id>" or "". */
export function responsibilityValue(item: AgendaItem) {
  if (item.serviceId) return "service:" + item.serviceId;
  return item.teamId ? "team:" + item.teamId : "";
}

export function applyResponsibility(item: AgendaItem, value: string) {
  const [kind, id = null] = value.split(":");
  item.serviceId = kind === responsibilityKinds[0] ? id : null;
  item.teamId = kind === responsibilityKinds[1] ? id : null;
}

/** Message key explaining why a preset block cannot be inserted, or "". */
export function blockRestriction(
  point: Preset,
  canAssign: boolean,
  selectableTeamIds: ReadonlySet<string>,
) {
  if (!point.teamId) return "";
  if (!canAssign) return "agenda.restriction.assign";
  if (!selectableTeamIds.has(point.teamId)) return "agenda.restriction.team";
  return "";
}

/** Message key explaining why the event type template cannot be applied, or "". */
export function templateBlocker(
  plan: AgendaResult,
  selectableTeamIds: ReadonlySet<string>,
) {
  if (!plan.template.some(({ teamId }) => teamId)) return "";
  if (!plan.canAssign) return "agenda.restriction.templateAssign";
  return plan.template.some((point) =>
    blockRestriction(point, plan.canAssign, selectableTeamIds),
  )
    ? "agenda.restriction.templateTeam"
    : "";
}

export function selectableTeams(plan: AgendaResult | undefined) {
  return new Set(
    (plan?.teams ?? [])
      .filter(({ selectable }) => selectable)
      .map(({ id }) => id),
  );
}

export function draftPoint(point: Preset): AgendaItem {
  return { ...point, id: crypto.randomUUID(), tasks: [], song: null };
}

export function emptyPoint(): AgendaItem {
  return {
    id: crypto.randomUUID(),
    title: "",
    duration: 5,
    notes: "",
    tasks: [],
    song: null,
  };
}

export function moveRow(rows: unknown[], index: number, offset: number) {
  if (rows[index] === undefined || rows[index + offset] === undefined) return;
  const [item] = rows.splice(index, 1);
  if (item !== undefined) rows.splice(index + offset, 0, item);
}

/** Rows of both lists, later rows replacing earlier ones with the same id. */
export function mergeById<T extends { id: string }>(first: T[], second: T[]) {
  return [
    ...new Map([...first, ...second].map((row) => [row.id, row])).values(),
  ];
}

/** Durations clamped like the server does when computing the timeline. */
export function timelineDurations(items: AgendaItem[]) {
  return items.map(({ duration }) => ({
    duration: Math.min(maxDuration, Math.max(0, duration || 0)),
  }));
}

/** A point with tasks, responsibility or a song needs the matching right to remove. */
export function canRemovePoint(item: AgendaItem, plan: AgendaResult) {
  const assigned = !!item.tasks.length || !!item.serviceId || !!item.teamId;
  return (!assigned || plan.canAssign) && (!item.song || plan.canChooseSongs);
}

/** Arrangements of the song that can be chosen, keeping the selected archived one. */
export function songArrangements(
  arrangements: Arrangement[],
  song: AgendaSong,
) {
  return arrangements.filter(
    (row) =>
      row.songId === song.id &&
      (!row.archivedAt || row.id === song.arrangementId),
  );
}

export function selectArrangement(
  song: AgendaSong,
  arrangement: Arrangement | undefined,
  arrangementId: string,
) {
  if (!arrangement && !arrangementId && !song.arrangementId) return;
  song.arrangement = "";
  song.arrangementId = arrangement?.id ?? null;
  song.key = arrangement?.defaultKey ?? "";
}

function createLookups(state: {
  plan: ShallowRef<AgendaResult | undefined>;
  people: Ref<AgendaResult["people"]>;
  arrangements: Ref<Arrangement[]>;
  songTitles: Ref<Record<string, string>>;
}) {
  const { t } = useI18n();
  const teams = computed(() => state.plan.value?.teams ?? []);
  const services = computed(() => state.plan.value?.services ?? []);
  const teamsById = computed(
    () => new Map(teams.value.map((team) => [team.id, team.name])),
  );
  const servicesById = computed(
    () => new Map(services.value.map((service) => [service.id, service])),
  );
  const arrangementById = computed(
    () => new Map(state.arrangements.value.map((row) => [row.id, row])),
  );
  const peopleById = computed(
    () =>
      new Map(
        state.people.value.map((person) => [
          person.id,
          person.firstName + " " + person.lastName,
        ]),
      ),
  );
  function teamName(item: AgendaItem) {
    const id = item.serviceId
      ? servicesById.value.get(item.serviceId)?.teamId
      : item.teamId;
    return id ? teamsById.value.get(id) : undefined;
  }
  /** Assigned person, else the responsible team, else "Offen". */
  function assignee(personId: string | null | undefined, item: AgendaItem) {
    return (
      peopleById.value.get(personId ?? "") ?? teamName(item) ?? t("agenda.open")
    );
  }
  function songInfo(song: AgendaSong) {
    const selected = arrangementById.value.get(song.arrangementId ?? "");
    return [
      selected?.name ?? song.arrangement,
      song.key || selected?.defaultKey,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return {
    ...state,
    teams,
    services,
    teamsById,
    servicesById,
    arrangementById,
    peopleById,
    teamName,
    assignee,
    songInfo,
  };
}

type AgendaLookups = ReturnType<typeof createLookups>;
const agendaKey: InjectionKey<AgendaLookups> = Symbol("agenda");

/** Shares the loaded plan and its lookups with the agenda components. */
export function provideAgenda(state: Parameters<typeof createLookups>[0]) {
  const lookups = createLookups(state);
  provide(agendaKey, lookups);
  return lookups;
}

export function useAgenda() {
  const lookups = inject(agendaKey);
  if (!lookups) throw new Error("useAgenda() needs provideAgenda()");
  return lookups;
}
