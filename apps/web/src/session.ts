import { defineStore } from "pinia";
import {
  matchesScope,
  permissions,
  type Permission,
  type Target,
  type dto,
} from "@gemeinde/shared";
import { ApiError, api, result, simulateAs } from "./api";
import type { z } from "zod";

type Actor = z.infer<typeof dto.actor>;

export const useSession = defineStore("session", {
  state: () => ({
    actor: null as Actor | null,
    loaded: false,
    health: false,
    parishName: "",
  }),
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
    async login(body: z.infer<typeof dto.credentials>) {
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
    async simulation(id: string) {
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
