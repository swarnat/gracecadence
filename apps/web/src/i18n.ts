import { watch } from "vue";
import { createI18n } from "vue-i18n";
import { setDateLocale } from "./date";
import { nav } from "./messages/nav";
import { common } from "./messages/common";
import { auth } from "./messages/auth";
import { meetings } from "./messages/meetings";
import { series } from "./messages/series";
import { templates } from "./messages/templates";
import { resources } from "./messages/resources";
import { availability } from "./messages/availability";
import { swap } from "./messages/swap";
import { changes } from "./messages/changes";
import { arrangements } from "./messages/arrangements";
import { feeds } from "./messages/feeds";
import { calendar } from "./messages/calendar";
import { service } from "./messages/service";
import { state } from "./messages/state";
import { person } from "./messages/person";
import { group } from "./messages/group";
import { admin } from "./messages/admin";
import { access } from "./messages/access";
import { mail } from "./messages/mail";
import { agenda } from "./messages/agenda";
import { events } from "./messages/events";
import { songs } from "./messages/songs";
import { announcements } from "./messages/announcements";
import { images } from "./messages/images";
import { richText } from "./messages/rich-text";
import { notifications } from "./messages/notifications";
import { posts } from "./messages/posts";
import { newsletters } from "./messages/newsletters";
import { routines } from "./messages/routines";
import { contact, followUps } from "./messages/followups";
import { wiki } from "./messages/wiki";
import { offers } from "./messages/offers";
import { guest } from "./messages/guest";
import { registrations } from "./messages/registrations";
import { facts } from "./messages/facts";
import { reports } from "./messages/reports";
import { publicPages } from "./messages/public-pages";
import { embedding, screens } from "./messages/public-screens";
import { documents } from "./messages/documents";
import { shell } from "./messages/shell";
import { account } from "./messages/account";
import { disclosure } from "./messages/disclosure";

const de = {
  app: "Gemeindeplanung",
  health: { ok: "System erreichbar", unavailable: "Server nicht erreichbar" },
  nav,
  common,
  auth,
  series,
  meetings,
  templates,
  resources,
  availability,
  swap,
  changes,
  arrangements,
  feeds,
  calendar,
  service,
  state,
  disclosure,
  person,
  group,
  admin,
  access,
  mail,
  agenda,
  events,
  songs,
  announcements,
  images,
  notifications,
  posts,
  wiki,
  followUps,
  newsletters,
  routines,
  contact,
  richText,
  offers,
  guest,
  registrations,
  facts,
  reports,
  publicPages,
  embedding,
  screens,
  documents,
  shell,
  account,
};

export const i18n = createI18n({
  legacy: false,
  locale: "de",
  fallbackLocale: "de",
  messages: { de },
});
watch(i18n.global.locale, setDateLocale, { immediate: true });
