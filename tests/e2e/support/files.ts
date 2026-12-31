import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** An image to upload; its name becomes "Chorprobe". */
export const photo = {
  name: "Chorprobe.png",
  mimeType: "image/png",
  buffer: readFileSync(resolve("apps/web/public/icon-512.png")),
};
