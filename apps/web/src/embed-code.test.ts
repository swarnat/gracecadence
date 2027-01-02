import { expect, it } from "vitest";
import { embedCode } from "./embed-code";

it("builds the code for a website with escaped filters", () => {
  expect(
    embedCode("https://plan.example", "events", "Termine", {
      standort: "",
      art: "",
    }),
  ).toBe(
    '<iframe src="https://plan.example/einbetten/termine" title="Termine" width="100%" height="600" style="border: 0" loading="lazy"></iframe>',
  );
  expect(
    embedCode("https://plan.example", "offers", 'Für "alle"', {
      standort: "nord",
      art: 'Kurs "A" & B',
    }),
  ).toContain(
    'src="https://plan.example/einbetten/angebote?standort=nord&amp;art=Kurs+%22A%22+%26+B" title="Für &quot;alle&quot;"',
  );
});
