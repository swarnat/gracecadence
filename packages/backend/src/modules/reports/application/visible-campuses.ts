import type { Permission } from "@gemeinde/contracts/access";
import { requireAllowed, type Principal } from "@gemeinde/foundation";

export type ReportActor = Principal<Permission, { campusId: string | null }>;
/** A column of the report; null stands for records without a campus. */
type Campus = { id: string | null; name: string };

const readReports = "report.read" satisfies Permission;
const noCampus: Campus = { id: null, name: "Ohne Standort" };

/** The columns somebody may see, or the one they chose. */
export function visibleCampuses(
  actor: ReportActor,
  all: Campus[],
  campusId?: string,
): Campus[] {
  const mayRead = ({ id }: Campus) =>
    actor.allows(readReports, { campusId: id });
  if (campusId) requireAllowed(actor.allows(readReports, { campusId }));
  const campuses = [...all, noCampus].filter(mayRead);
  requireAllowed(campuses.length > 0);
  return campusId ? campuses.filter(({ id }) => id === campusId) : campuses;
}
