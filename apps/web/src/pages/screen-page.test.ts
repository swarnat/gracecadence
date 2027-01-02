// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../api";
import { testPlugins } from "../test-plugins";
import ScreenPage from "./ScreenPage.vue";

beforeEach(() => {
  vi.useFakeTimers();
  location.hash = "#token=geheim";
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  location.hash = "";
});

const answer = () =>
  Promise.resolve({
    data: { events: [], announcements: [] },
    response: new Response(null),
  }) as never;

/** Opens the screen; its first answer waits for the returned function. */
async function open() {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(api, "GET").mockImplementation(answer);
  const post = vi
    .spyOn(api, "POST")
    .mockImplementation(() => held.then(answer) as never);
  const page = mount(ScreenPage, {
    global: {
      plugins: [...testPlugins, createPinia()],
      // Measures its text, which happy-dom cannot.
      stubs: { ScreenEvents: true },
    },
  });
  await flushPromises();
  expect(post).toHaveBeenCalledOnce();
  return { page, post, release };
}

it("asks again every two minutes", async () => {
  const { page, post, release } = await open();
  release();
  await flushPromises();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(post).toHaveBeenCalledTimes(2);
  page.unmount();
});

it("stops asking when somebody leaves during an answer", async () => {
  const { page, post, release } = await open();
  page.unmount();
  release();
  await flushPromises();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(post).toHaveBeenCalledOnce();
});
