import type { Plugin } from "./plugin-api";

export const parishNote: Plugin = {
  id: "parish-note",
  api: 1,
  version: "1.0.0",
  requires: {},
  modules: [],
  history: [
    { fields: { note: "text" }, upgrade: () => ({ note: "" }) },
    {
      fields: { note: "text", changes: "integer" },
      upgrade: (state) => ({ ...state, changes: 0 }),
    },
  ],
  operations: [
    {
      name: "save",
      permission: "settings.manage",
      input: { note: "text" },
      run: (state, input) => ({ ...input, changes: Number(state.changes) + 1 }),
    },
  ],
  acceptSettings: ({ name }, state) => name.length >= 3 && name !== state.note,
};
