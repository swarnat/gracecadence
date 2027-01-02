/** Lists that other websites may show, with their path. */
export const embeddedPages = {
  events: "/einbetten/termine",
  offers: "/einbetten/angebote",
} as const;
export type EmbeddedContent = keyof typeof embeddedPages;

const escaped = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");

/** HTML that shows a list on another website; empty filters are left out. */
export function embedCode(
  origin: string,
  content: EmbeddedContent,
  title: string,
  filter: { standort: string; art: string },
) {
  const url = new URL(embeddedPages[content], origin);
  for (const [key, value] of Object.entries(filter))
    if (value) url.searchParams.set(key, value);
  return `<iframe src="${escaped(url.href)}" title="${escaped(title)}" width="100%" height="600" style="border: 0" loading="lazy"></iframe>`;
}
