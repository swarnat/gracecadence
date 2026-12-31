import type {
  RichTextBlock,
  RichTextColor,
  RichTextTone,
} from "@gemeinde/contracts/rich-text";

/**
 * Tags and classes of formatted text, shared by the reader and the editor so
 * that both look the same. The styles are in rich-text.css.
 */
type ElementAttrs<Type extends RichTextBlock["type"]> = Extract<
  RichTextBlock,
  { type: Type; attrs: object }
>["attrs"];
export type ImageAttrs = ElementAttrs<"image">;
export type GalleryAttrs = ElementAttrs<"gallery">;
export type ButtonAttrs = ElementAttrs<"linkButton">;

/** Below the title of the text, which is a second or third level heading. */
export const headingTag = (level: number) => `h${Math.min(level + 3, 6)}`;
export const headingClass = (level: number) => `rt-title-${level}`;
export const alignClass = (align: string | null | undefined) =>
  align ? `rt-align-${align}` : undefined;
export const colorClass = (color: RichTextColor) => `rt-color-${color}`;
export const highlightClass = (color: RichTextColor) => `rt-mark-${color}`;
export const calloutClass = (tone: RichTextTone) =>
  `rt-callout rt-callout--${tone}`;
export const imageClass = ({
  width,
  place,
}: Pick<ImageAttrs, "width" | "place">) =>
  `rt-image rt-image--${width} rt-image--${place}`;
export const linkAttrs = (href: string) => ({
  href,
  target: "_blank",
  rel: "noopener noreferrer",
});
