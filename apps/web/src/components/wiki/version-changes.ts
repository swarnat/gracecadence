import { richTextLines } from "@gemeinde/contracts/rich-text";
import { diffWordsWithSpace } from "diff";
import type { WikiVersion } from "../../types";

type Contents = Pick<WikiVersion, "title" | "text">;
/** `kind` names the element that marks the words. */
type Change = { value: string; kind?: "ins" | "del" };

const words = ({ title, text }: Contents) =>
  [title, ...richTextLines(text)].join("\n");

/** The words that a version added and removed; nothing for the oldest one. */
export const versionChanges = ({
  previous,
  ...version
}: Contents & { previous: Contents | null }): Change[] | undefined =>
  previous
    ? diffWordsWithSpace(words(previous), words(version)).map(
        ({ value, added, removed }) => {
          if (added) return { value, kind: "ins" };
          return removed ? { value, kind: "del" } : { value };
        },
      )
    : undefined;
