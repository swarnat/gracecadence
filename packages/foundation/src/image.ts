/** Reads the few facts about JPG and PNG files that an upload check needs. */

export type ImageMediaType = "image/png" | "image/jpeg";

const pngSignature = "89504e470d0a1a0a0000000d49484452";
const jpegSignature = "ffd8ff";
const jpegHeaderSize = 2;
/** JPEG markers that start a frame and therefore carry the picture size. */
const jpegFrames = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);
const jpegExifMarker = 0xe1;
const jpegScanMarker = 0xda;
const exifSignature = "457869660000";
const exifOrientationTag = 0x0112;
const exifEntrySize = 12;

function hex(data: Uint8Array) {
  return Array.from(data, (value) => value.toString(16).padStart(2, "0")).join(
    "",
  );
}

function viewOf(data: Uint8Array) {
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

function hasPngEnd(data: Uint8Array) {
  const view = viewOf(data);
  for (let offset = 8; offset + 12 <= data.length;) {
    const size = view.getUint32(offset);
    if (offset + 12 + size > data.length) return false;
    if (view.getUint32(offset + 4) === 0x49454e44)
      return size === 0 && view.getUint32(offset + 8) === 0xae426082;
    offset += size + 12;
  }
  return false;
}

/** The format by content, not by name; undefined for anything else. */
export function imageMediaType(
  content: Uint8Array,
): ImageMediaType | undefined {
  if (
    content.length >= 45 &&
    hex(content.subarray(0, 16)) === pngSignature &&
    hasPngEnd(content)
  )
    return "image/png";
  if (
    content.length >= 4 &&
    hex(content.subarray(0, 3)) === jpegSignature &&
    content.some((byte, index) => byte === 0xff && content[index + 1] === 0xd9)
  )
    return "image/jpeg";
  return undefined;
}

/** The segments of a JPEG file before its picture data. */
function* jpegSegments(content: Uint8Array) {
  const view = viewOf(content);
  let offset = jpegHeaderSize;
  while (offset + 4 <= content.length && content[offset] === 0xff) {
    const marker = view.getUint8(offset + 1);
    if (marker === jpegScanMarker) return;
    if (marker === 0xff) {
      // Fill byte before the marker.
      offset += 1;
      continue;
    }
    const end = offset + 2 + view.getUint16(offset + 2);
    yield { marker, body: content.subarray(offset + 4, end) };
    offset = end;
  }
}

function jpegSize(content: Uint8Array) {
  for (const { marker, body } of jpegSegments(content))
    if (jpegFrames.has(marker) && body.length >= 5) {
      const view = viewOf(body);
      return { width: view.getUint16(3), height: view.getUint16(1) };
    }
  return undefined;
}

/** Stored width and height; undefined if the file does not name them. */
export function imageSize(content: Uint8Array, mediaType: ImageMediaType) {
  if (mediaType === "image/jpeg") return jpegSize(content);
  const view = viewOf(content);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** The orientation entry of the first directory in a TIFF block. */
function tiffOrientation(tiff: Uint8Array) {
  if (tiff.length < 8) return undefined;
  const view = viewOf(tiff);
  const littleEndian = view.getUint16(0) === 0x4949;
  const directory = view.getUint32(4, littleEndian);
  if (directory + 2 > tiff.length) return undefined;
  const count = view.getUint16(directory, littleEndian);
  for (let index = 0; index < count; index++) {
    const entry = directory + 2 + index * exifEntrySize;
    if (entry + exifEntrySize > tiff.length) return undefined;
    if (view.getUint16(entry, littleEndian) === exifOrientationTag)
      return view.getUint16(entry + 8, littleEndian);
  }
  return undefined;
}

/**
 * How a camera stored the picture, as the EXIF value 1 (upright) to 8. Phones
 * rely on it instead of turning the pixels.
 */
export function imageOrientation(content: Uint8Array): number {
  if (hex(content.subarray(0, 3)) !== jpegSignature) return 1;
  for (const { marker, body } of jpegSegments(content)) {
    if (marker !== jpegExifMarker) continue;
    if (hex(body.subarray(0, 6)) !== exifSignature) continue;
    const value = tiffOrientation(body.subarray(6));
    if (value !== undefined && value >= 1 && value <= 8) return value;
  }
  return 1;
}
