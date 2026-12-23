import {
  matchesScope,
  type Permission,
  permissions,
  type Target,
} from "@gemeinde/contracts/access";
import { defineStore } from "pinia";
import { ApiError, api, result, simulateAs } from "./api";
import type { Actor, Credentials, EnabledModules } from "./types";

export const useSession = defineStore("session", {
  state: () => ({
    actor: null as Actor | null,
    modules: null as EnabledModules | null,
    epoch: 0,
    loaded: false,
    bootstrap: "idle",
    health: false,
    parishName: "",
  }),
  getters: {
    /** A simulated session only reads; every write control stays hidden. */
    readOnly: (state) => !!state.actor?.simulation,
  },
  actions: {
    async prepare() {
      this.modules = null;
      const loading = this.load();
      const epoch = this.epoch;
      this.bootstrap = "loading";
      try {
        if (!(await loading)) return false;
        const modules = this.actor
          ? await result(api.GET("/api/features"))
          : null;
        if (epoch !== this.epoch) return false;
        this.modules = modules;
        this.bootstrap = "ready";
        return true;
      } catch (error) {
        if (epoch !== this.epoch) return false;
        if (error instanceof ApiError && error.status === 401) {
          this.clear();
          return true;
        }
        this.bootstrap = "error";
        throw error;
      }
    },
    async load() {
      const epoch = ++this.epoch;
      try {
        const actor = await result(api.GET("/api/auth/me"));
        if (epoch !== this.epoch) return false;
        if (
          actor.personId !== this.actor?.personId ||
          actor.simulation !== this.actor.simulation
        ) {
          this.modules = null;
          if (this.bootstrap === "ready") this.bootstrap = "idle";
        }
        this.actor = actor;
      } catch (error) {
        if (epoch !== this.epoch) return false;
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        this.actor = null;
        this.modules = null;
      }
      this.loaded = true;
      return true;
    },
    async login(body: Credentials) {
      await result(api.POST("/api/auth/login", { body }));
      await this.load();
    },
    async logout() {
      this.clear();
      try {
        await result(api.POST("/api/auth/logout"));
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
      }
      this.clear();
    },
    rejectUnauthorized(epoch: number | undefined) {
      if (!this.actor || epoch !== this.epoch) return false;
      this.clear();
      return true;
    },
    clear() {
      this.epoch++;
      this.bootstrap = "idle";
      simulateAs("");
      this.actor = null;
      this.modules = null;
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
