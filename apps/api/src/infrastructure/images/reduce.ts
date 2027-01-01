import { imageSize, type ImageSize } from "@gemeinde/contracts/images";
import sharp from "sharp";

const longestEdge: Record<ImageSize, number> = { small: 640, large: 2048 };
/** Photos of current phones have up to 50 million. */
const maxPixels = 60_000_000;
const quality = 82;

// Uploads are untrusted: only the loaders of the accepted formats stay usable.
sharp.block({ operation: ["VipsForeignLoad"] });
sharp.unblock({
  operation: [
    "VipsForeignLoadJpegBuffer",
    "VipsForeignLoadPngBuffer",
    "VipsForeignLoadWebpBuffer",
  ],
});
sharp.cache(false);
sharp.concurrency(1);

async function reduce(content: Uint8Array) {
  const source = sharp(content, { limitInputPixels: maxPixels }).autoOrient();
  const [small, large] = await Promise.all(
    [imageSize.enum.small, imageSize.enum.large].map((size) =>
      source
        .clone()
        .resize({
          width: longestEdge[size],
          height: longestEdge[size],
          fit: "inside",
          withoutEnlargement: true,
        })
        // Without keepMetadata() place, device and thumbnail are left out.
        .webp({ quality })
        .toBuffer({ resolveWithObject: true }),
    ),
  );
  if (!small || !large) return null;
  const { width, height } = large.info;
  return { small: small.data, large: large.data, width, height };
}

/** The same image for mail programs, some of which do not know WebP. */
export const asJpeg = async (content: Uint8Array) =>
  new Uint8Array(
    await sharp(content, { limitInputPixels: maxPixels })
      .flatten({ background: "white" })
      .jpeg({ quality })
      .toBuffer(),
  );

/**
 * Reduces one image at a time, because an unpacked photo takes hundreds of
 * megabytes. Files that cannot be read as an image give null.
 */
export function createReducer() {
  let last: Promise<unknown> = Promise.resolve();
  return (content: Uint8Array) => {
    const next = last.then(() => reduce(content).catch(() => null));
    last = next;
    return next;
  };
}
