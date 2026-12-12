import { requireFixture } from "../../../tests/fixture";
import { describe, expect, it } from "vitest";
import { coverFixture, pdfFixture } from "./document-fixtures";
import { apiTest } from "./support/api";

const { env, office, client, login, person, group, member, grant, invite } =
  apiTest();

describe("Dokumente", () => {
  it("veröffentlicht einzelne Dateien und stabile Serienlinks für dieselbe aktuelle Ausgabe", async () => {
    const guest = client();
    const series = await office.add<{ id: string; slug: string }>(
      "/api/document-series",
      {
        name: "Kircheninformation",
        slug: "kircheninformation",
      },
    );
    const latest = `/api/public/document-series/${series.slug}/latest`;
    const publicLink = (id: string) => `/api/public/documents/${id}`;
    const publish = (id: string, published = true) =>
      office.json(`/api/documents/${id}/publication`, "PATCH", { published });
    const october = { pdf: pdfFixture("Oktober"), cover: coverFixture(192) };
    const november = { pdf: pdfFixture("November"), cover: coverFixture(512) };
    const december = { pdf: pdfFixture("Dezember"), cover: coverFixture(192) };

    function upload(
      title: string,
      month: string,
      files: { pdf: Buffer<ArrayBuffer>; cover?: Buffer<ArrayBuffer> },
      seriesId?: string,
    ) {
      const form = new FormData();
      form.set("title", title);
      form.set("issueDate", `2026-${month}-01`);
      if (seriesId) form.set("seriesId", seriesId);
      form.set(
        "pdf",
        new Blob([files.pdf], { type: "application/pdf" }),
        "heft.pdf",
      );
      if (files.cover)
        form.set(
          "cover",
          new Blob([files.cover], { type: "image/png" }),
          "titel.png",
        );
      return form;
    }
    async function checkFile(
      path: string,
      expected: Buffer,
      mediaType: string,
    ) {
      const response = await guest.call(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("content-type")).toBe(mediaType);
      expect(response.headers.get("content-disposition")).toContain(
        mediaType === "application/pdf" ? "attachment" : "inline",
      );
      expect(response.headers.get("cache-control")).toMatch(
        /^public, max-age=/,
      );
      const etag = response.headers.get("etag");
      expect(etag).toMatch(/^"[a-f0-9]{64}"$/);
      const cached = await guest.call(path, "GET", undefined, {
        "If-None-Match": requireFixture(etag),
      });
      expect(cached.status).toBe(304);
      expect(await cached.text()).toBe("");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(Buffer.from(await response.arrayBuffer())).toEqual(expected);
    }

    expect((await guest.call(latest + "/ausgabe.pdf")).status).toBe(404);
    expect(
      (
        await guest.call(
          "/api/documents",
          "POST",
          upload("Oktober", "10", october, series.id),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await office.call(
          "/api/documents",
          "POST",
          upload("Oktober", "10", october, series.id),
          { origin: "https://extern.example" },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await office.call(
          "/api/documents",
          "POST",
          upload("Ohne Titelbild", "10", { pdf: october.pdf }, series.id),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await office.call(
          "/api/documents",
          "POST",
          upload("Falsches Format", "10", { pdf: Buffer.from("Textdatei") }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await office.call(
          "/api/documents",
          "POST",
          upload("Zu großes Titelbild", "10", {
            pdf: october.pdf,
            cover: Buffer.alloc(3 * 1024 * 1024 + 1),
          }),
        )
      ).status,
    ).toBe(413);

    const nov = await office.add<{ id: string; publishedAt: null }>(
      "/api/documents",
      upload("November", "11", november, series.id),
    );
    expect(nov.publishedAt).toBeNull();
    expect((await guest.call(publicLink(nov.id) + "/ausgabe.pdf")).status).toBe(
      404,
    );
    expect((await guest.call(publicLink(nov.id) + "/titelbild")).status).toBe(
      404,
    );
    expect(
      (await guest.call(`/api/documents/${nov.id}/files/ausgabe.pdf`)).status,
    ).toBe(401);
    expect(
      (await office.call(`/api/documents/${nov.id}/files/ausgabe.pdf`)).status,
    ).toBe(200);
    await publish(nov.id);

    const oct = await office.add(
      "/api/documents",
      upload("Oktober", "10", october, series.id),
    );
    await publish(oct.id);
    const dec = await office.add(
      "/api/documents",
      upload("Dezember", "12", december, series.id),
    );
    await checkFile(latest + "/ausgabe.pdf", november.pdf, "application/pdf");
    await checkFile(latest + "/titelbild", november.cover, "image/png");
    await checkFile(
      publicLink(oct.id) + "/ausgabe.pdf",
      october.pdf,
      "application/pdf",
    );

    await publish(dec.id);
    await checkFile(latest + "/ausgabe.pdf", december.pdf, "application/pdf");
    await checkFile(latest + "/titelbild", december.cover, "image/png");
    expect(
      (
        await office.call(
          `/api/documents/${dec.id}`,
          "PATCH",
          upload("Überarbeitet", "12", december),
        )
      ).status,
    ).toBe(409);
    await publish(dec.id, false);
    await checkFile(latest + "/ausgabe.pdf", november.pdf, "application/pdf");
    await checkFile(latest + "/titelbild", november.cover, "image/png");
    expect((await guest.call(publicLink(dec.id) + "/ausgabe.pdf")).status).toBe(
      404,
    );

    const revised = pdfFixture("Dezember korrigiert");
    const draftRoute = `/api/documents/${dec.id}`;
    const invalidUpdate = await office.call(
      draftRoute,
      "PATCH",
      upload("Ungültige Überarbeitung", "12", {
        pdf: revised,
        cover: Buffer.from("Kein Titelbild"),
      }),
    );
    expect(invalidUpdate.status).toBe(400);
    const afterInvalidUpdate = await office.call(
      draftRoute + "/files/ausgabe.pdf",
    );
    expect(Buffer.from(await afterInvalidUpdate.arrayBuffer())).toEqual(
      december.pdf,
    );
    const metadataOnly = new FormData();
    metadataOnly.set("title", "Dezember intern");
    metadataOnly.set("issueDate", "2026-12-01");
    expect(await office.json(draftRoute, "PATCH", metadataOnly)).toMatchObject({
      title: "Dezember intern",
      hasCover: true,
    });
    const afterMetadata = await office.call(draftRoute + "/files/ausgabe.pdf");
    expect(Buffer.from(await afterMetadata.arrayBuffer())).toEqual(
      december.pdf,
    );
    await office.json(
      `/api/documents/${dec.id}`,
      "PATCH",
      upload("Dezember korrigiert", "12", { pdf: revised }),
    );
    const published = await publish(dec.id);
    expect(await publish(dec.id)).toEqual(published);
    await checkFile(
      publicLink(dec.id) + "/ausgabe.pdf",
      revised,
      "application/pdf",
    );
    await checkFile(latest + "/titelbild", december.cover, "image/png");
    await office.json(`/api/document-series/${series.id}`, "PATCH", {
      name: "Gemeindebrief",
      slug: "andere-kennung",
    });
    await checkFile(latest + "/ausgabe.pdf", revised, "application/pdf");

    const single = await office.add(
      "/api/documents",
      upload("Aushang", "12", { pdf: december.pdf }),
    );
    await publish(single.id);
    await checkFile(
      publicLink(single.id) + "/ausgabe.pdf",
      december.pdf,
      "application/pdf",
    );
    expect(
      (await guest.call(publicLink(single.id) + "/titelbild")).status,
    ).toBe(404);
    const binaryAudit = await env.db.auditLog.findMany({
      where: { model: "DocumentFile" },
    });
    expect(binaryAudit.length).toBeGreaterThan(5);
    for (const entry of binaryAudit)
      expect(entry.after).not.toHaveProperty("content");

    const editorPerson = await person("Redaktion");
    const editors = await group("Redaktion", "USER");
    await member(
      editors.id,
      editorPerson.id,
      requireFixture(editors.roles[0]).id,
    );
    await invite(editorPerson.id, "redaktion@example.test");
    const editor = await login("redaktion@example.test");
    expect((await editor.call("/api/document-series")).status).toBe(403);
    await grant(editors.id, "document.manage");
    expect((await editor.call("/api/document-series")).status).toBe(200);
  });
});
