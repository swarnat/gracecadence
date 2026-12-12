import { describe, expect, it } from "vitest";
import { ApiError, result } from "./api";

function failed(status: number, error: unknown) {
  return result(
    Promise.resolve({ error, response: new Response(null, { status }) }),
  );
}

describe("result", () => {
  it("reads the message of every error code from the error object", async () => {
    await expect(
      failed(429, {
        error: { message: "Zu viele Versuche.", code: "rate_limited" },
      }),
    ).rejects.toEqual(new ApiError(429, "Zu viele Versuche."));
  });

  it("appends only details that the message does not repeat", async () => {
    await expect(
      failed(400, {
        error: {
          message: "Titel fehlt.",
          details: [
            { path: "title", message: "Titel fehlt." },
            { path: "date", message: "Ungültiges Datum." },
          ],
        },
      }),
    ).rejects.toThrow("Titel fehlt. (date · Ungültiges Datum.)");
  });

  it("falls back to the HTTP status", async () => {
    await expect(failed(502, undefined)).rejects.toThrow("HTTP 502");
  });
});
