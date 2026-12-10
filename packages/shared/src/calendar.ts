import type { EventGroupColor } from "@gemeinde/contracts/events";
export {
  eventGroupColorOptions,
  type EventGroupColor,
} from "@gemeinde/contracts/events";

export const eventGroupColors = {
  GREEN: "#17663e",
  BLUE: "#2346c8",
  PURPLE: "#5b3fc4",
  ORANGE: "#c2410c",
  TEAL: "#0f7a6e",
  PINK: "#a6337a",
  RED: "#b23c41",
  OCHRE: "#8a6b16",
  INDIGO: "#4d52a5",
} as const satisfies Record<EventGroupColor, string>;
