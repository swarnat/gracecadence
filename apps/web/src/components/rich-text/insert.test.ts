import { maxGalleryImages, richText } from "@gemeinde/contracts/rich-text";
import { describe, expect, it } from "vitest";
import { imageElements } from "./insert";

const images = (count: number) =>
  Array.from({ length: count }, () => ({ id: crypto.randomUUID() }));

describe("imageElements", () => {
  it("splits many images into galleries that the server accepts", () => {
    const content = imageElements(images(maxGalleryImages + 2));
    expect(content).toHaveLength(2);
    expect(richText.safeParse({ type: "doc", content }).success).toBe(true);
    expect(imageElements(images(1))).toMatchObject([{ type: "image" }]);
    expect(imageElements([])).toEqual([]);
  });
});
