import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { mebibytes, requireFile, uploadedFile } from "./upload";

const file = { originalname: "lied.sng", buffer: Buffer.from("x") };
const request = (files: unknown) => ({ files }) as unknown as Request;

describe("upload helpers", () => {
  it("returns the first file of a field", () => {
    expect(uploadedFile(request({ file: [file] }), "file")).toBe(file);
    expect(uploadedFile(request({ other: [file] }), "file")).toBeUndefined();
    expect(uploadedFile(request(undefined), "file")).toBeUndefined();
  });

  it("rejects a missing required file as invalid input", () => {
    expect(requireFile(request({ file: [file] }), "file", "Fehlt.")).toBe(file);
    expect(() => requireFile(request({}), "file", "Fehlt.")).toThrow(
      expect.objectContaining({ code: "invalid", message: "Fehlt." }),
    );
  });

  it("formats byte limits as whole MiB", () => {
    expect(mebibytes(3 * 1024 * 1024)).toBe(3);
    expect(mebibytes(15 * 1024 * 1024)).toBe(15);
  });
});
