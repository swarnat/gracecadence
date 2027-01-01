import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { useOpenTasks } from "./open-tasks";

const answers: ((services: number) => void)[] = [];

describe("open tasks", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    answers.length = 0;
    vi.spyOn(api, "GET").mockImplementation(
      () =>
        new Promise<unknown>((resolve) => {
          answers.push((services) => {
            resolve({
              data: { services, bookings: 1 },
              response: new Response(null, {
                status: services < 0 ? 500 : 200,
              }),
            });
          });
        }) as never,
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the last numbers when a read fails", async () => {
    const tasks = useOpenTasks();
    const first = tasks.refresh();
    answers[0]?.(2);
    await first;
    expect(tasks.total).toBe(3);
    const second = tasks.refresh();
    answers[1]?.(-1);
    await second;
    expect(tasks.total).toBe(3);
  });

  it("ignores answers for the previous person and older answers", async () => {
    const tasks = useOpenTasks();
    const previous = tasks.refresh();
    tasks.clear();
    answers[0]?.(5);
    await previous;
    expect(tasks.total).toBe(0);
    const older = tasks.refresh();
    const newer = tasks.refresh();
    answers[2]?.(1);
    answers[1]?.(4);
    await Promise.all([older, newer]);
    expect(tasks.services).toBe(1);
  });
});
