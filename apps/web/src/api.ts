import createClient from "openapi-fetch";
import type { paths } from "./api.generated";

export const api = createClient<paths>({
  baseUrl: "",
  credentials: "same-origin",
});

let simulation = "";
export function simulateAs(personId: string) {
  simulation = personId;
}

api.use({
  onRequest({ request }) {
    if (simulation) request.headers.set("x-simulate-person", simulation);
    return request;
  },
});

/** For requests a page repeats by itself; they do not count as its use. */
export const inBackground = { headers: { "x-background": "1" } };

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function result<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await request;
  if (response.ok && data !== undefined) return data;
  const payload = error as
    | {
        error?: {
          message?: string;
          details?: { path: string; message: string }[];
        };
      }
    | null
    | undefined;
  const message = payload?.error?.message;
  // Registry errors repeat their first issue as the message.
  const details = payload?.error?.details
    ?.filter((detail) => detail.message !== message)
    .map((detail) => detail.path + " · " + detail.message)
    .join(", ");
  throw new ApiError(
    response.status,
    (message ?? "HTTP " + response.status) +
      (details ? " (" + details + ")" : ""),
  );
}

export function saveDownload(file: Blob, fileName: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
