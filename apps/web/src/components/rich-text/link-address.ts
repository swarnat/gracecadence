import { richTextLink } from "@gemeinde/contracts/rich-text";

const mailAddress = /^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/u;
const scheme = /^[a-z][a-z\d+.-]*:/iu;

/**
 * A complete address for what somebody typed: "example.org" and
 * "buero@example.org" are enough. Undefined if it cannot become a link.
 */
export function linkAddress(typed: string) {
  const text = typed.trim();
  let address = text;
  if (mailAddress.test(text)) address = "mailto:" + text;
  else if (!scheme.test(text)) address = "https://" + text;
  const { success, data } = richTextLink.safeParse(address);
  return success && (scheme.test(text) || address.includes("."))
    ? data
    : undefined;
}
