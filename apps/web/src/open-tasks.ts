import { minutes } from "@gemeinde/foundation";
import { defineStore } from "pinia";
import { api, inBackground, result } from "./api";
import type { OpenTasks } from "./types";

/** How often the menu looks for new requests by itself. */
export const openTasksInterval = minutes(1);

/** Requests that wait for the signed-in person; the menu shows how many. */
export const useOpenTasks = defineStore("open-tasks", {
  state: (): OpenTasks & { reads: number } => ({
    services: 0,
    bookings: 0,
    reads: 0,
  }),
  getters: {
    total: ({ services, bookings }) => services + bookings,
  },
  actions: {
    /** Keeps the old numbers when it fails; the menu is no place for errors. */
    async refresh() {
      const read = ++this.reads;
      const tasks = await result(api.GET("/api/tasks", inBackground)).catch(
        () => undefined,
      );
      // A later read or another person has taken over in the meantime.
      if (tasks && read === this.reads) Object.assign(this, tasks);
    },
    clear() {
      this.reads++;
      this.services = 0;
      this.bookings = 0;
    },
  },
});
