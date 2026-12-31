import { describe, expect, it } from "vitest";
import { uploadEach } from "./uploads";

const file = (name: string) => new File(["x"], name);

describe("uploading several files", () => {
  it("keeps the order and names the files that failed", async () => {
    const sent: string[] = [];
    const failures = await uploadEach(
      [file("a.jpg"), file("b.jpg"), file("c.jpg"), file("d.jpg")],
      ({ name }) => {
        sent.push(name);
        if (name === "b.jpg") return Promise.reject(new Error("Zu groß"));
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- covers failures that are no errors
        if (name === "c.jpg") return Promise.reject("offline");
        return Promise.resolve();
      },
      "Unbekannt",
    );
    expect(sent).toEqual(["a.jpg", "b.jpg", "c.jpg", "d.jpg"]);
    expect(failures).toEqual(["b.jpg · Zu groß", "c.jpg · Unbekannt"]);
  });
});
