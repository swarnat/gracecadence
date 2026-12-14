import {
  matchesScope,
  type Permission,
  permissions,
  type Target,
} from "@gemeinde/contracts/access";
import { defineStore } from "pinia";
import { ApiError, api, result, simulateAs } from "./api";
import type { Actor, Credentials } from "./types";

export const useSession = defineStore("session", {
  state: () => ({
    actor: null as Actor | null,
    loaded: false,
    health: false,
    parishName: "",
  }),
  getters: {
    /** A simulated session only reads; every write control stays hidden. */
    readOnly: (state) => !!state.actor?.simulation,
  },
  actions: {
    async load() {
      try {
        this.actor = await result(api.GET("/api/auth/me"));
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        this.actor = null;
      }
      this.loaded = true;
    },
    async login(body: Credentials) {
      await result(api.POST("/api/auth/login", { body }));
      await this.load();
    },
    async logout() {
      simulateAs("");
      try {
        await result(api.POST("/api/auth/logout"));
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
      }
      this.clear();
    },
    clear() {
      simulateAs("");
      this.actor = null;
      this.parishName = "";
      this.loaded = true;
    },
    async simulate(id: string) {
      simulateAs(id);
      try {
        await this.load();
      } catch (error) {
        simulateAs("");
        await this.load();
        throw error;
      }
    },
    has(permission: Permission, level = permissions[permission].level) {
      return (
        this.actor?.rights.some(
          (right) => right.permission === permission && right.level >= level,
        ) ?? false
      );
    },
    can(
      permission: Permission,
      target: Target = {},
      level = permissions[permission].level,
    ) {
      return (
        this.actor?.rights.some(
          (right) =>
            right.permission === permission &&
            right.level >= level &&
            matchesScope(right.scope, target),
        ) ?? false
      );
    },
    /** True when the actor holds any of the permissions for the target. */
    canAny(list: readonly Permission[], target: Target = {}) {
      return list.some((permission) => this.can(permission, target));
    },
    /** True when the actor holds any of the permissions in any scope. */
    hasAny(list: readonly Permission[]) {
      return list.some((permission) => this.has(permission));
    },
    async checkHealth() {
      try {
        const health: { status: string } = await result(api.GET("/health"));
        this.health = health.status === "ok";
      } catch {
        this.health = false;
      }
    },
  },
});
