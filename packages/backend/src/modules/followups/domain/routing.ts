type Route = {
  campusId: string | null;
  occasionId: string | null;
  responsibleId: string;
};

/**
 * Who takes care of a request. A rule for the occasion wins over one for the
 * campus, and a rule for both over either of them.
 */
export function routeFor<Found extends Route>(
  routes: readonly Found[],
  request: Pick<Route, "campusId" | "occasionId">,
) {
  const weight = ({ campusId, occasionId }: Route) =>
    (occasionId ? 2 : 0) + (campusId ? 1 : 0);
  return routes
    .filter(
      ({ campusId, occasionId }) =>
        (!campusId || campusId === request.campusId) &&
        (!occasionId || occasionId === request.occasionId),
    )
    .sort((a, b) => weight(b) - weight(a))[0];
}
