import { StreamableFile } from "@nestjs/common";
import type { Response } from "express";

/** Only answers are cached, no errors: a limit concerns a single client. */
export async function cached<Result>(
  response: Response,
  answer: Promise<Result>,
) {
  const result = await answer;
  response.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
  return result;
}

export function calendarFile(text: string, download = false) {
  return new StreamableFile(Buffer.from(text), {
    type: "text/calendar; charset=utf-8",
    disposition: download ? 'attachment; filename="termin.ics"' : undefined,
  });
}
