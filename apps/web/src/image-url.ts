import type { ImageSize } from "@gemeinde/contracts/images";

/** Where the browser gets an image; the server checks the access each time. */
export const imageUrl = (id: string, size: ImageSize = "large") =>
  `/api/images/${id}/file?size=${size}`;
