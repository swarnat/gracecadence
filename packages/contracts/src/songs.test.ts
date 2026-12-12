import { describe, expect, it } from "vitest";
import {
  normalizeSongTags,
  songDetailsInput,
  songSelectLink,
  songTagKey,
} from "./songs.js";

describe("song tags", () => {
  it("compares tags without case, composition and repeated spaces", () => {
    expect(songTagKey("  Advent   Zeit ")).toBe("advent zeit");
    expect(songTagKey("Mu\u0308de")).toBe(songTagKey("Müde"));
    expect(songTagKey("ÄRGER")).toBe("ärger");
  });

  it("keeps the first spelling of tags with the same key", () => {
    expect(
      normalizeSongTags(["Lobpreis", " lobpreis ", "Advent  Zeit", "   "]),
    ).toEqual([
      { name: "Lobpreis", key: "lobpreis" },
      { name: "Advent Zeit", key: "advent zeit" },
    ]);
  });
});

describe("songSelectLink", () => {
  it("builds the link from the CCLI number unless one is stored", () => {
    expect(songSelectLink(null, "7138371")).toBe(
      "https://songselect.ccli.com/songs/7138371/",
    );
    expect(
      songSelectLink("https://songselect.ccli.com/songs/1/", "7138371"),
    ).toBe("https://songselect.ccli.com/songs/1/");
    expect(songSelectLink(null, null)).toBeNull();
  });

  it("builds links that the input schema accepts", () => {
    const songSelectUrl = songSelectLink(null, "7138371");
    expect(
      songDetailsInput.safeParse({
        youtubeUrl: null,
        spotifyUrl: null,
        songSelectUrl,
        tags: [],
      }).success,
    ).toBe(true);
  });
});
