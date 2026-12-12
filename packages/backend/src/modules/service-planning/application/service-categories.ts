import {
  serviceCategoryCommand,
  type ServiceCategoryCommand,
  type ServicePlanningQuery,
} from "@gemeinde/contracts/service-planning";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  UseCaseError,
} from "@gemeinde/foundation";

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
  assertWritable(actor);
  requireAllowed(actor.canManage);
  const input = parseInput(serviceCategoryCommand, command);
  return port.inTransaction(async (tx) => {
    if (input.name === "service-categories.create.v1")
      return tx.create(input.title);
    const { categoryId } = input;
    if (input.name === "service-categories.rename.v1")
      return tx.rename(categoryId, input.title);
    const archive = input.name === "service-categories.archive.v1";
    if (archive && (await tx.hasActiveServices(categoryId)))
      throw UseCaseError.conflict("Die Kategorie enthält noch aktive Dienste.");
    return tx.setArchivedAt(categoryId, archive ? port.now() : null);
  });
}

export function listServiceCategories<Category>(
  _query: Extract<ServicePlanningQuery, { name: "service-categories.list.v1" }>,
  canManage: boolean,
  list: () => Promise<Category[]>,
) {
  requireAllowed(canManage);
  return list();
}
