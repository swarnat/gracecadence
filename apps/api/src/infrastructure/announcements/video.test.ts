import { describe, expect, it } from "vitest";
import { slideScript, variableFrameRate } from "./video";

describe("announcement video", () => {
  it("shows each slide once and marks the end with a closing frame", () => {
    expect(slideScript(["a.ppm", "b.ppm"], 10)).toBe(
      [
        "ffconcat version 1.0",
        "file a.ppm\nduration 10.00",
        "file b.ppm\nduration 9.96",
        "file b.ppm\nduration 0.04",
        "",
      ].join("\n"),
    );
  });

  it("chooses the frame rate option of the installed ffmpeg", () => {
    const option = (version: string) =>
      variableFrameRate(`ffmpeg version ${version} Copyright (c)`)[0];
    expect(option("4.4.2-0ubuntu0.22.04.1")).toBe("-vsync");
    expect(option("5.0.1")).toBe("-vsync");
    expect(option("5.1")).toBe("-fps_mode");
    expect(option("6.1.1-3ubuntu5")).toBe("-fps_mode");
    expect(option("n8.0")).toBe("-fps_mode");
    expect(option("N-109542-g1bf1cc2")).toBe("-fps_mode");
  });
});
