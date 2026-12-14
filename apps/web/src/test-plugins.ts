import type { Plugin } from "vue";
import { QBtn, QDialog, Quasar } from "quasar";
import { i18n } from "./i18n";

/** Plugins for mounting components in unit tests, like main.ts registers them. */
export const testPlugins: (Plugin | [Plugin, ...unknown[]])[] = [
  i18n,
  [Quasar, { components: { QBtn, QDialog } }],
];
