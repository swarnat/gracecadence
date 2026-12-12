import { describe, expect, it, vi } from "vitest";
import { normalizeSongTags, songFileLimit } from "@gemeinde/contracts/songs";
import { readSongBeamer } from "../domain/songbeamer.js";
import { updateSongDetails } from "./song-details.js";

const songId = "5f7c2e3a-8d0b-4c1e-9a6f-2b3c4d5e6f70";
const actor = {
  simulation: false,
  canRead: true,
  canEdit: true,
  canArrange: true,
};
const input = {
  youtubeUrl: "https://www.youtube.com/watch?v=abc",
  spotifyUrl: null,
  songSelectUrl: null,
  tags: ["Lobpreis", " lobpreis ", "Advent  Zeit", "Weihnachten"],
};
const command = {
  name: "songs.update-details.v1" as const,
  songId,
  input,
};

describe("Links und Schlagworte von Liedern", () => {
  it("liest die CCLI-Liednummer aus dem SongBeamer-Kopf", () => {
    const file = (header: string) =>
      readSongBeamer(
        "Lied.sng",
        Buffer.from(`#Title=Lied\r\n${header}\r\n---\r\nVers 1\r\nText`),
        songFileLimit,
      ).ccli;
    expect(file("#CCLI=7138371")).toBe("7138371");
    expect(file("#ccli= 4556538 ")).toBe("4556538");
    expect(file("#CCLI=keine Nummer")).toBeNull();
    expect(file("#Author=Ohne CCLI")).toBeNull();
  });

  it("speichert bereinigte Angaben über den Port", async () => {
    const save = vi.fn().mockResolvedValue({ id: songId });
    await expect(updateSongDetails(command, actor, save)).resolves.toEqual({
      id: songId,
    });
    expect(save).toHaveBeenCalledWith(songId, {
      youtubeUrl: input.youtubeUrl,
      spotifyUrl: null,
      songSelectUrl: null,
      tags: normalizeSongTags(input.tags),
    });
  });

  it("weist fremde Hosts, fehlende Rechte, Simulation und unbekannte Lieder ab", async () => {
    const save = vi.fn().mockResolvedValue(null);
    await expect(
      updateSongDetails(
        {
          ...command,
          input: { ...input, spotifyUrl: "javascript:alert(1)" },
        },
        actor,
        save,
      ),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      updateSongDetails(
        {
          ...command,
          input: { ...input, youtubeUrl: "http://www.youtube.com/watch?v=1" },
        },
        actor,
        save,
      ),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      updateSongDetails(
        {
          ...command,
          input: { ...input, songSelectUrl: "https://example.com/songs/1/" },
        },
        actor,
        save,
      ),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      updateSongDetails(command, { ...actor, canEdit: false }, save),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      updateSongDetails(command, { ...actor, simulation: true }, save),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(save).not.toHaveBeenCalled();
    await expect(updateSongDetails(command, actor, save)).rejects.toMatchObject(
      { code: "not_found" },
    );
  });
});
