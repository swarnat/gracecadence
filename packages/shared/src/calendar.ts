import type { EventGroupColor } from "@gemeinde/contracts/events";
export {
  eventGroupColorOptions,
  type EventGroupColor,
} from "@gemeinde/contracts/events";

export const eventGroupColors = {
  GREEN: "#247052",
  BLUE: "#2560a5",
  PURPLE: "#7951a7",
  ORANGE: "#a54d1c",
  TEAL: "#147b82",
  PINK: "#a74077",
  RED: "#b23c41",
  OCHRE: "#8a6b16",
  INDIGO: "#4d52a5",
} as const satisfies Record<EventGroupColor, string>;
