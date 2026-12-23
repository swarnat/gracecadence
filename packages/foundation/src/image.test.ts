import { describe, expect, it } from "vitest";
import { imageMediaType, imageOrientation, imageSize } from "./index.js";

const bytes = (...parts: (number | readonly number[])[]) =>
  Uint8Array.from(parts.flat());
const uint16 = (value: number) => [value >> 8, value & 0xff];
const uint32 = (value: number) => [...uint16(value >>> 16), ...uint16(value)];
const ascii = (text: string) => [...new TextEncoder().encode(text)];
const segment = (marker: number, body: number[]) => [
  0xff,
  marker,
  ...uint16(body.length + 2),
  ...body,
];
const frame = segment(0xc0, [8, ...uint16(600), ...uint16(800), 1]);
const jpeg = (...segments: number[][]) =>
  bytes([0xff, 0xd8], segments.flat(), [0xff, 0xda, 0, 2, 0xff, 0xd9]);

function exif(orientation: number, littleEndian = false) {
  const order = (value: number[]) =>
    littleEndian ? [...value].reverse() : value;
  return segment(0xe1, [
    ...ascii("Exif\0\0"),
    ...ascii(littleEndian ? "II" : "MM"),
    ...order(uint16(42)),
    ...order(uint32(8)),
    ...order(uint16(1)),
    ...order(uint16(0x0112)),
    ...order(uint16(3)),
    ...order(uint32(1)),
    ...order(uint16(orientation)),
    ...uint16(0),
  ]);
}

const png = bytes(
  [0x89, ...ascii("PNG\r\n"), 0x1a, 0x0a],
  [...uint32(13), ...ascii("IHDR"), ...uint32(320), ...uint32(200)],
  [8, 2, 0, 0, 0, ...uint32(0)],
  [...uint32(0), ...ascii("IEND"), ...uint32(0xae426082)],
);

describe("image facts", () => {
  it("recognises PNG and JPG by content and reads their size", () => {
    expect(imageMediaType(png)).toBe("image/png");
    expect(imageSize(png, "image/png")).toEqual({ width: 320, height: 200 });
    const photo = jpeg(exif(6), frame);
    expect(imageMediaType(photo)).toBe("image/jpeg");
    expect(imageSize(photo, "image/jpeg")).toEqual({ width: 800, height: 600 });
  });

  it("rejects other and truncated files", () => {
    expect(imageMediaType(bytes(ascii("GIF89a")))).toBeUndefined();
    expect(imageMediaType(png.subarray(0, -4))).toBeUndefined();
    expect(imageMediaType(bytes())).toBeUndefined();
    // Intact chunks without the closing one, and a chunk beyond the end.
    expect(
      imageMediaType(bytes([...png.subarray(0, 33)], Array(12).fill(0))),
    ).toBeUndefined();
    expect(
      imageMediaType(bytes([...png.subarray(0, 33)], Array(12).fill(255))),
    ).toBeUndefined();
    expect(imageSize(jpeg(), "image/jpeg")).toBeUndefined();
  });

  it("reads the orientation in both byte orders", () => {
    expect(imageOrientation(jpeg(exif(6), frame))).toBe(6);
    expect(imageOrientation(jpeg(exif(8, true), frame))).toBe(8);
  });

  it("skips fill bytes, other metadata and other entries", () => {
    const xmp = segment(0xe1, ascii("http://ns.adobe.com/xap/1.0/"));
    const width = [...uint16(0x0100), ...uint16(3), ...uint32(1), 0, 9, 0, 0];
    const turned = [...uint16(0x0112), ...uint16(3), ...uint32(1), 0, 3, 0, 0];
    const directory = [...ascii("MM"), 0, 42, ...uint32(8), ...uint16(2)];
    const entries = [...ascii("Exif\0\0"), ...directory, ...width, ...turned];
    const photo = jpeg([0xff], xmp, segment(0xe1, entries), frame);
    expect(imageOrientation(photo)).toBe(3);
    expect(imageSize(photo, "image/jpeg")).toEqual({ width: 800, height: 600 });
  });

  it("treats a missing or broken orientation as upright", () => {
    expect(imageOrientation(png)).toBe(1);
    expect(imageOrientation(jpeg(frame))).toBe(1);
    expect(imageOrientation(jpeg(exif(9), frame))).toBe(1);
    const tiff = [...ascii("MM"), 0, 42];
    for (const body of [
      tiff,
      [...tiff, ...uint32(0xffffffff)],
      [...tiff, ...uint32(8), ...uint16(1)],
      [...tiff, ...uint32(8), ...uint16(0)],
    ])
      expect(
        imageOrientation(
          jpeg(segment(0xe1, [...ascii("Exif\0\0"), ...body]), frame),
        ),
      ).toBe(1);
  });
});
