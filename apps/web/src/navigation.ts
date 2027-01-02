import {
  announcementPermissions,
  offerPermissions,
  documentPermissions,
  eventGroupPermissions,
  factEntryPermissions,
  type Permission,
} from "@gemeinde/contracts/access";
import { songReadPermissions } from "@gemeinde/contracts/songs";
import type { useOpenTasks } from "./open-tasks";
import type { useSession } from "./session";

type Session = ReturnType<typeof useSession>;
type OpenTasks = ReturnType<typeof useOpenTasks>;
type NavGroup = "plan" | "parish" | "admin";
type NavLink = {
  to: string;
  group: NavGroup;
  /** Message key of the menu entry. */
  label: string;
  glyph: string;
  show: (session: Session) => boolean;
  /** Requests on the page that wait for an answer. */
  waiting?: (tasks: OpenTasks) => number;
};

/** Any administration area; session.hasAny checks the default level of each right. */
const adminPermissions: readonly Permission[] = [
  "settings.manage",
  "group.type.manage",
  "eventGroup.manage",
  "venue.manage",
  "service.manage",
  "routine.manage",
  "audit.read",
  "access.manage",
];

/** A screen covers a campus or all of them, never a single group. */
export const mayManageScreens = (session: Pick<Session, "actor">) =>
  session.actor?.rights.some(
    ({ permission, scope }) =>
      permission === "public.publish" &&
      (scope.kind === "GLOBAL" || scope.kind === "CAMPUS"),
  ) ?? false;

export const navGroups: readonly NavGroup[] = ["plan", "parish", "admin"];

/** Main menu in display order; each entry shows only with its rights. */
export const navLinks: readonly NavLink[] = [
  {
    to: "/kalender",
    group: "plan",
    label: "nav.calendar",
    glyph: "▦",
    // Members find the meetings of their groups here without any right.
    show: () => true,
  },
  {
    to: "/eventgruppen",
    group: "plan",
    label: "nav.eventGroups",
    glyph: "▧",
    show: (session) => session.hasAny(eventGroupPermissions),
  },
  {
    to: "/dienstplan",
    group: "plan",
    label: "nav.plan",
    glyph: "▤",
    show: (session) => session.hasAny(["service.read", "service.assign"]),
  },
  {
    to: "/meine-dienste",
    group: "plan",
    label: "nav.mine",
    glyph: "✓",
    show: () => true,
    waiting: ({ services }) => services,
  },
  {
    to: "/aufgaben",
    group: "plan",
    label: "nav.followUps",
    glyph: "☑",
    // Everybody can be responsible for a follow-up.
    show: () => true,
    waiting: ({ followUps }) => followUps,
  },
  {
    to: "/ressourcen",
    group: "plan",
    label: "nav.resources",
    glyph: "□",
    show: (session) =>
      session.hasAny([
        "resource.read",
        "resource.manage",
        "resource.book",
        "resource.approve",
      ]),
    waiting: ({ bookings }) => bookings,
  },
  {
    to: "/beitraege",
    group: "parish",
    label: "nav.posts",
    glyph: "¶",
    // Members read the posts of their groups here without any right.
    show: () => true,
  },
  {
    to: "/wiki",
    group: "parish",
    label: "nav.wiki",
    glyph: "≡",
    // Members read the areas of their groups here without any right.
    show: () => true,
  },
  {
    to: "/personen",
    group: "parish",
    label: "nav.people",
    glyph: "○",
    show: (session) => session.has("person.read"),
  },
  {
    to: "/gruppen",
    group: "parish",
    label: "nav.groups",
    glyph: "◎",
    show: (session) => session.has("group.read"),
  },
  {
    to: "/anmeldungen",
    group: "parish",
    label: "nav.registrations",
    glyph: "✎",
    // Everybody with an account may register for published offers.
    show: () => true,
  },
  {
    to: "/angebote",
    group: "parish",
    label: "nav.offers",
    glyph: "◈",
    show: (session) => session.hasAny(offerPermissions),
  },
  {
    to: "/nachrichten",
    group: "parish",
    label: "nav.mail",
    glyph: "✉",
    show: (session) => session.hasAny(["mail.send", "mail.template.manage"]),
  },
  {
    to: "/dokumente",
    group: "parish",
    label: "nav.documents",
    glyph: "▧",
    show: (session) => session.canAny(documentPermissions),
  },
  {
    to: "/abkuendigungen",
    group: "parish",
    label: "nav.announcements",
    glyph: "▣",
    show: (session) => session.canAny(announcementPermissions),
  },
  {
    to: "/lieder",
    group: "parish",
    label: "nav.songs",
    glyph: "♫",
    show: (session) => session.canAny(songReadPermissions),
  },
  {
    to: "/auswertungen",
    group: "parish",
    label: "nav.reports",
    glyph: "▥",
    show: (session) => session.hasAny(["report.read", ...factEntryPermissions]),
  },
  {
    to: "/verwaltung",
    group: "admin",
    label: "nav.admin",
    glyph: "⚙",
    show: (session) =>
      session.hasAny(adminPermissions) || mayManageScreens(session),
  },
  {
    to: "/rechte",
    group: "admin",
    label: "nav.access",
    glyph: "◇",
    show: (session) => session.hasAny(["access.manage", "access.simulate"]),
  },
];

const areas = new Map<string, keyof import("./types").EnabledModules>([
  ["/abkuendigungen", "announcements"],
  ["/dokumente", "documents"],
  ["/lieder", "songs"],
  ["/ressourcen", "resources"],
  ["/events/:id/ablaufplan", "agenda"],
]);
export function enabled(session: Session, path: string) {
  const key = areas.get(path);
  return !key || session.modules?.[key] === true;
}
