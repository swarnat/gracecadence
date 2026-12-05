import type {
  EventTemplateInput,
  EventTemplateOptions,
  EventTemplateView,
} from "@gemeinde/contracts/events";
import { UseCaseError } from "@gemeinde/foundation";

type Target = { eventGroupId: string; campusId: string };
type TemplateActor = {
  simulation: boolean;
  manage(target: Target): boolean;
  use(target: Target): boolean;
};
export interface TemplateStore {
  group(id: string): Promise<Target | null>;
  list(groupId: string): Promise<EventTemplateView[]>;
  options(campusId: string): Promise<EventTemplateOptions>;
  load(groupId: string, id: string): Promise<EventTemplateView | null>;
  save(
    groupId: string,
    input: EventTemplateInput,
    id?: string,
  ): Promise<EventTemplateView>;
  archive(id: string): Promise<EventTemplateView>;
}
async function allowed(
  store: TemplateStore,
  actor: TemplateActor,
  groupId: string,
  mode: "read" | "options" | "write",
) {
  const target = await store.group(groupId);
  if (!target)
    throw new UseCaseError(
      "not_found",
      "Die Eventgruppe wurde nicht gefunden.",
    );
  if (
    !(mode === "read"
      ? actor.use(target) || actor.manage(target)
      : actor.manage(target)) ||
    (mode === "write" && actor.simulation)
  )
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  return target;
}
export async function listTemplates(
  store: TemplateStore,
  actor: TemplateActor,
  groupId: string,
) {
  await allowed(store, actor, groupId, "read");
  return store.list(groupId);
}
export async function templateOptions(
  store: TemplateStore,
  actor: TemplateActor,
  groupId: string,
) {
  const { campusId } = await allowed(store, actor, groupId, "options");
  return store.options(campusId);
}
export async function saveTemplate(
  store: TemplateStore,
  actor: TemplateActor,
  groupId: string,
  input: EventTemplateInput,
  id?: string,
) {
  const { campusId } = await allowed(store, actor, groupId, "write");
  if (id && !(await store.load(groupId, id)))
    throw new UseCaseError(
      "not_found",
      "Die Eventvorlage wurde nicht gefunden.",
    );
  const serviceIds = input.services.map(({ serviceId }) => serviceId);
  if (
    new Set(serviceIds).size !== serviceIds.length ||
    new Set(input.resourceIds).size !== input.resourceIds.length
  )
    throw new UseCaseError(
      "invalid",
      "Dienste und Ressourcen dürfen jeweils nur einmal vorkommen.",
    );
  const options = await store.options(campusId);
  if (
    !options.venues.some(({ id }) => id === input.venueId) ||
    !options.eventTypes.some(({ id }) => id === input.eventTypeId) ||
    serviceIds.some(
      (serviceId) => !options.services.some(({ id }) => id === serviceId),
    ) ||
    input.resourceIds.some(
      (resourceId) => !options.resources.some(({ id }) => id === resourceId),
    )
  )
    throw new UseCaseError(
      "not_found",
      "Ein Ort, Veranstaltungstyp, Dienst oder eine Ressource ist nicht verfügbar.",
    );
  return store.save(groupId, input, id);
}
export async function archiveTemplate(
  store: TemplateStore,
  actor: TemplateActor,
  groupId: string,
  id: string,
) {
  await allowed(store, actor, groupId, "write");
  if (!(await store.load(groupId, id)))
    throw new UseCaseError(
      "not_found",
      "Die Eventvorlage wurde nicht gefunden.",
    );
  return store.archive(id);
}
