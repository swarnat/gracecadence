export function agendaTimeline(
  start: Date | string,
  items: readonly { duration: number }[],
) {
  let elapsed = +new Date(start);
  return items.map(({ duration }) => {
    const startsAt = new Date(elapsed).toISOString();
    elapsed += duration * 60_000;
    return { startsAt, endsAt: new Date(elapsed).toISOString() };
  });
}
