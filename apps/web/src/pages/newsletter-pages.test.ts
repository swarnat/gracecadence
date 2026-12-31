// @vitest-environment happy-dom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import OwnNewsletters from "../components/newsletters/OwnNewsletters.vue";
import { testPlugins } from "../test-plugins";
import NewsletterSubscriptionPage from "./NewsletterSubscriptionPage.vue";
import PublicNewslettersPage from "./PublicNewslettersPage.vue";

const answer = (data: unknown, status = 200) =>
  Promise.resolve({
    data: status === 200 ? data : undefined,
    error: status === 200 ? undefined : { error: { message: "Abgelehnt" } },
    response: new Response(null, { status }),
  }) as never;
const show = async (page: object) => {
  const wrapper = mount(page, {
    global: { plugins: [...testPlugins, createPinia()] },
  });
  await flushPromises();
  return wrapper;
};
const letter = { id: "a", name: "Gemeindebrief", description: "Monatlich" };

afterEach(() => {
  vi.restoreAllMocks();
  location.hash = "";
});

describe("the page of a mailed link", () => {
  async function open(confirmed: boolean, status = 200) {
    location.hash = "#token=geheim";
    const post = vi
      .spyOn(api, "POST")
      .mockImplementation(() =>
        answer({ newsletter: letter.name, confirmed }, status),
      );
    return { post, page: await show(NewsletterSubscriptionPage) };
  }

  it("confirms only after a click", async () => {
    const { page, post } = await open(false);
    expect(post).toHaveBeenCalledOnce();
    await page.get("button").trigger("click");
    await flushPromises();
    expect(post).toHaveBeenLastCalledWith("/api/newsletter-link/confirm", {
      body: { token: "geheim" },
    });
    expect(page.get("[role=status]").text()).toContain(letter.name);
  });

  it("ends a confirmed subscription", async () => {
    const { page, post } = await open(true);
    await page.get("button").trigger("click");
    await flushPromises();
    expect(post).toHaveBeenLastCalledWith("/api/newsletter-link/end", {
      body: { token: "geheim" },
    });
  });

  it("offers nothing for a link that is no longer valid", async () => {
    const { page } = await open(true, 404);
    expect(page.find("button").exists()).toBe(false);
    expect(page.text()).toContain("Dieser Link gilt nicht mehr");
  });
});

describe("the public page", () => {
  it("sends the chosen newsletter and asks to confirm the address", async () => {
    vi.spyOn(api, "GET").mockImplementation(() =>
      answer({ parish: "Mitte", newsletters: [letter] }),
    );
    const post = vi
      .spyOn(api, "POST")
      .mockImplementation(() => answer({ ok: true }));
    const page = await show(PublicNewslettersPage);
    expect(page.get("h1").text()).toContain("Mitte");
    await page.get("input[type=email]").setValue("gast@example.test");
    await page.get("form").trigger("submit");
    await flushPromises();
    expect(post).toHaveBeenCalledWith("/api/public/newsletters/subscriptions", {
      body: {
        newsletterId: letter.id,
        email: "gast@example.test",
        consent: true,
        website: "",
      },
    });
    expect(page.find("form").exists()).toBe(false);
    expect(page.get("[role=status]").text()).toContain("bestätige");
  });

  it("says when there is nothing to subscribe to", async () => {
    vi.spyOn(api, "GET").mockImplementation(() =>
      answer({ parish: "", newsletters: [] }),
    );
    const page = await show(PublicNewslettersPage);
    expect(page.find("form").exists()).toBe(false);
  });
});

describe("the own newsletters", () => {
  it("shows the stored state again when a change fails", async () => {
    vi.spyOn(api, "GET").mockImplementation(() =>
      answer([{ ...letter, subscribed: false }]),
    );
    const put = vi
      .spyOn(api, "PUT")
      .mockImplementation(() => answer(undefined, 400));
    const page = await show(OwnNewsletters);
    await page.get("input").setValue(true);
    await flushPromises();
    expect(put).toHaveBeenCalledOnce();
    expect(page.get("input").element.checked).toBe(false);
    expect(page.text()).toContain("Abgelehnt");
  });
});
