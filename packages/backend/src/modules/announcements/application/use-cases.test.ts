import type { AnnouncementItem } from "@gemeinde/contracts/announcements";
import { describe, expect, it } from "vitest";
import { announcementActor } from "./capabilities.js";
import {
  deleteAnnouncement,
  deleteExpiredAnnouncements,
  listAnnouncements,
  previewAnnouncement,
  renderAnnouncementVideo,
  uploadAnnouncement,
  type AnnouncementTransaction,
} from "./use-cases.js";

const actor = (...granted: string[]) =>
  announcementActor({
    simulation: false,
    allows: (permission) => granted.includes(permission),
  });
const manager = actor("announcement.manage");
const downloader = actor("announcement.download");
const outsider = actor("settings.manage");

const ids = [1, 2, 3].map(
  (number) => `00000000-0000-4000-8000-00000000000${number}`,
) as [string, string, string];
/** 24 December 2026, half an hour after midnight in Berlin. */
const christmasEve = new Date("2026-12-23T23:30:00Z");

/** Signature, IHDR with the given size and IEND of a PNG. */
function png(width = 16, height = 9) {
  const content = new Uint8Array(45);
  const view = new DataView(content.buffer);
  content.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  view.setUint32(8, 13);
  view.setUint32(12, 0x49484452);
  view.setUint32(16, width);
  view.setUint32(20, height);
  view.setUint32(37, 0x49454e44);
  view.setUint32(41, 0xae426082);
  return content;
}

function memory(initial: AnnouncementItem[] = [], now = christmasEve) {
  let rows = [...initial];
  const rendered: { names: string[]; seconds: number }[] = [];
  const tx: AnnouncementTransaction = {
    create({ fileName, deleteOn }) {
      const row = { id: ids[2], fileName, deleteOn };
      rows.push(row);
      return Promise.resolve(row);
    },
    delete(id) {
      const found = rows.some((row) => row.id === id);
      rows = rows.filter((row) => row.id !== id);
      return Promise.resolve(found);
    },
    deleteBefore(firstDay) {
      rows = rows.filter(({ deleteOn }) => deleteOn >= firstDay);
      return Promise.resolve();
    },
  };
  const kept = (firstDay: string) =>
    rows.filter(({ deleteOn }) => deleteOn >= firstDay);
  return {
    rows: () => rows.map(({ fileName }) => fileName),
    rendered,
    now: () => now,
    inTransaction: <T>(work: (tx: AnnouncementTransaction) => Promise<T>) =>
      work(tx),
    list: (firstDay: string) => Promise.resolve(kept(firstDay)),
    image: (id: string, firstDay: string) =>
      Promise.resolve(
        kept(firstDay).some((row) => row.id === id)
          ? { content: png(), mediaType: "image/png" }
          : null,
      ),
    async render(
      slides: { fileName: string; load(): Promise<Uint8Array> }[],
      seconds: number,
    ) {
      for (const slide of slides) await slide.load();
      rendered.push({ names: slides.map(({ fileName }) => fileName), seconds });
      return new Uint8Array([1]);
    },
  };
}

const items: AnnouncementItem[] = [
  { id: ids[0], fileName: "past.png", deleteOn: "2026-12-23" },
  { id: ids[1], fileName: "today.png", deleteOn: "2026-12-24" },
  { id: ids[2], fileName: "later.png", deleteOn: "2026-12-25" },
];
const list = { name: "announcements.list.v1" } as const;
const upload = (deleteOn: string, content = png()) =>
  ({
    name: "announcements.upload.v1",
    fileName: "new.png",
    input: { deleteOn },
    content,
  }) as const;
const remove = (announcementId: string) =>
  ({ name: "announcements.delete.v1", announcementId }) as const;
const preview = (announcementId: string) =>
  ({ name: "announcements.preview-image.v1", announcementId }) as const;
const video = (announcementIds: string[], secondsPerSlide = 10) =>
  ({
    name: "announcements.render-video.v1",
    input: { announcementIds, secondsPerSlide },
  }) as const;
const code = (value: string) =>
  expect.objectContaining({ code: value }) as Error;

describe("announcement rights", () => {
  it("lets either right read, but neither includes the other", async () => {
    const port = memory(items);
    for (const reader of [manager, downloader])
      await expect(listAnnouncements(reader, list, port)).resolves.toHaveLength(
        2,
      );
    await expect(
      uploadAnnouncement(downloader, upload("2026-12-25"), port),
    ).rejects.toThrow(code("forbidden"));
    await expect(
      deleteAnnouncement(downloader, remove(ids[1]), port),
    ).rejects.toThrow(code("forbidden"));
    await expect(
      renderAnnouncementVideo(manager, video([ids[1]]), port),
    ).rejects.toThrow(code("forbidden"));
  });

  it("refuses everyone else and every change in a simulation", async () => {
    const port = memory(items);
    await expect(listAnnouncements(outsider, list, port)).rejects.toThrow(
      code("forbidden"),
    );
    await expect(
      previewAnnouncement(outsider, preview(ids[1]), port),
    ).rejects.toThrow(code("forbidden"));
    const simulated = {
      ...manager,
      ...downloader,
      canManage: true,
      simulation: true,
    };
    await expect(
      uploadAnnouncement(simulated, upload("2026-12-25"), port),
    ).rejects.toThrow(code("forbidden"));
    await expect(
      deleteAnnouncement(simulated, remove(ids[1]), port),
    ).rejects.toThrow(code("forbidden"));
    await expect(
      renderAnnouncementVideo(simulated, video([ids[1]]), port),
    ).rejects.toThrow(code("forbidden"));
    expect(port.rendered).toEqual([]);
  });
});

describe("deletion day", () => {
  it("keeps an image on its deletion day and deletes it the day after", async () => {
    const lastMinute = memory(items, new Date("2026-12-24T22:59:00Z"));
    await deleteExpiredAnnouncements(lastMinute);
    expect(lastMinute.rows()).toEqual(["today.png", "later.png"]);
    const nextDay = memory(items, new Date("2026-12-24T23:00:00Z"));
    await deleteExpiredAnnouncements(nextDay);
    expect(nextDay.rows()).toEqual(["later.png"]);
  });

  it("hides an expired image even before the cleanup has run", async () => {
    const port = memory(items);
    const names = (await listAnnouncements(manager, list, port)).map(
      ({ fileName }) => fileName,
    );
    expect(names).toEqual(["today.png", "later.png"]);
    await expect(
      previewAnnouncement(manager, preview(ids[0]), port),
    ).rejects.toThrow(code("not_found"));
    await expect(
      renderAnnouncementVideo(downloader, video([ids[0], ids[1]]), port),
    ).rejects.toThrow(code("not_found"));
  });

  it("accepts today as deletion day, but no day before", async () => {
    const port = memory();
    await uploadAnnouncement(manager, upload("2026-12-24"), port);
    await expect(
      uploadAnnouncement(manager, upload("2026-12-23"), port),
    ).rejects.toThrow("Vergangenheit");
    expect(port.rows()).toEqual(["new.png"]);
  });
});

describe("images and video", () => {
  it("rejects other formats, empty and oversized pictures", async () => {
    const port = memory();
    for (const [content, failure] of [
      [new Uint8Array([1, 2, 3]), "invalid"],
      [png(0, 9), "invalid"],
      [png(10_000, 10_000), "invalid"],
      [new Uint8Array(10 * 1024 * 1024 + 1), "too_large"],
    ] as const)
      await expect(
        uploadAnnouncement(manager, upload("2026-12-25", content), port),
      ).rejects.toThrow(code(failure));
    expect(port.rows()).toEqual([]);
  });

  it("reports an unknown image when deleting", async () => {
    const port = memory(items);
    await expect(
      deleteAnnouncement(manager, remove(ids[1]), port),
    ).resolves.toEqual({ ok: true });
    await expect(
      deleteAnnouncement(manager, remove(ids[1]), port),
    ).rejects.toThrow(code("not_found"));
  });

  it("renders the chosen images in list order", async () => {
    const port = memory(items);
    await renderAnnouncementVideo(downloader, video([ids[2], ids[1]], 7), port);
    expect(port.rendered).toEqual([
      { names: ["today.png", "later.png"], seconds: 7 },
    ]);
  });

  it("rejects an empty or repeated choice and impossible durations", async () => {
    const port = memory(items);
    for (const command of [
      video([]),
      video([ids[1], ids[1]]),
      video([ids[1]], 0),
      video([ids[1]], 121),
      video([ids[1]], 1.5),
    ])
      await expect(
        renderAnnouncementVideo(downloader, command, port),
      ).rejects.toThrow(code("invalid"));
  });
});
