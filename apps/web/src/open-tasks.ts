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
    followUps: 0,
    notifications: 0,
    reads: 0,
  }),
  getters: {
    total: ({ services, bookings, followUps }) =>
      services + bookings + followUps,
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
      return tasks;
    },
    /**
     * Marks notifications as read, named by themselves or by what they are
     * about; all without ids. A failure only leaves them unread.
     */
    async markRead(ids?: string[]) {
      await result(
        api.PATCH("/api/notifications/read", {
          ...inBackground,
          body: { ids },
        }),
      ).catch(() => undefined);
      await this.refresh();
    },
    /** What the page shows needs no further hint. */
    async noticeShown(subjectIds: string[]) {
      if (!subjectIds.length) return;
      const tasks = await this.refresh();
      if (tasks?.notifications) await this.markRead(subjectIds);
    },
    clear() {
      this.reads++;
      this.services = 0;
      this.bookings = 0;
      this.followUps = 0;
      this.notifications = 0;
    },
  },
});
