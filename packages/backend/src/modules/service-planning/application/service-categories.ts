import {
  serviceCategoryCommand,
  type ServiceCategoryCommand,
  type ServicePlanningQuery,
} from "@gemeinde/contracts/service-planning";
import { UseCaseError } from "@gemeinde/foundation";

export interface CategoryTransaction<Category> {
  create(name: string): Promise<Category>;
  rename(id: string, name: string): Promise<Category>;
  setArchivedAt(id: string, at: Date | null): Promise<Category>;
  hasActiveServices(id: string): Promise<boolean>;
}

export async function changeServiceCategory<Category>(
  command: ServiceCategoryCommand,
  actor: { simulation: boolean; canManage: boolean },
  port: {
    now(): Date;
    inTransaction<T>(
      work: (tx: CategoryTransaction<Category>) => Promise<T>,
    ): Promise<T>;
  },
) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
  assertCanManage(actor.canManage);
  const parsed = serviceCategoryCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const input = parsed.data;
  return port.inTransaction(async (tx) => {
    if (input.name === "service-categories.create.v1")
      return tx.create(input.title);
    const { categoryId } = input;
    if (input.name === "service-categories.rename.v1")
      return tx.rename(categoryId, input.title);
    const archive = input.name === "service-categories.archive.v1";
    if (archive && (await tx.hasActiveServices(categoryId)))
      throw new UseCaseError(
        "conflict",
        "Die Kategorie enthält noch aktive Dienste.",
      );
    return tx.setArchivedAt(categoryId, archive ? port.now() : null);
  });
}

function assertCanManage(canManage: boolean) {
  if (!canManage)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
}

export function listServiceCategories<Category>(
  _query: Extract<ServicePlanningQuery, { name: "service-categories.list.v1" }>,
  canManage: boolean,
  list: () => Promise<Category[]>,
) {
  assertCanManage(canManage);
  return list();
}
