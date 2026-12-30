// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { useConfirmRequest } from "../confirm";
import { testPlugins } from "../test-plugins";
import FormDialog from "./FormDialog.vue";

const { pending, answer } = useConfirmRequest();

async function show() {
  const open = ref(false);
  const busy = ref(false);
  const editing = ref(true);
  const wrapper = mount(
    defineComponent({
      components: { FormDialog },
      setup: () => ({ open, busy, editing }),
      template: `<FormDialog v-model="open" :busy="busy">
        <div><input v-if="editing" class="field-under-test" /></div>
      </FormDialog>`,
    }),
    { global: { plugins: testPlugins }, attachTo: document.body },
  );
  open.value = true;
  await flushPromises();
  return {
    open,
    busy,
    editing,
    type() {
      const input = document.querySelector(".field-under-test");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    },
    async clickBeside() {
      document
        .querySelector(".q-dialog__backdrop")
        ?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      await flushPromises();
    },
    unmount: () => {
      wrapper.unmount();
    },
  };
}

describe("FormDialog", () => {
  afterEach(() => {
    answer(false);
    document.body.innerHTML = "";
  });

  it("closes without a question while nothing was entered", async () => {
    const dialog = await show();
    await dialog.clickBeside();
    expect(pending.value).toBeUndefined();
    expect(dialog.open.value).toBe(false);
    dialog.unmount();
  });

  it("asks before it throws input away", async () => {
    const dialog = await show();
    dialog.type();
    await dialog.clickBeside();
    expect(pending.value?.title).toBe("Eingaben verwerfen?");
    answer(false);
    await flushPromises();
    expect(dialog.open.value).toBe(true);
    await dialog.clickBeside();
    answer(true);
    await flushPromises();
    expect(dialog.open.value).toBe(false);

    // The next time it starts afresh.
    dialog.open.value = true;
    await flushPromises();
    await dialog.clickBeside();
    expect(pending.value).toBeUndefined();
    expect(dialog.open.value).toBe(false);
    dialog.unmount();
  });

  it("does not ask once the form with the input is gone", async () => {
    const dialog = await show();
    dialog.type();
    dialog.editing.value = false;
    await flushPromises();
    await dialog.clickBeside();
    expect(pending.value).toBeUndefined();
    expect(dialog.open.value).toBe(false);
    dialog.unmount();
  });

  it("stays open while saving", async () => {
    const dialog = await show();
    dialog.busy.value = true;
    await flushPromises();
    await dialog.clickBeside();
    expect(pending.value).toBeUndefined();
    expect(dialog.open.value).toBe(true);
    dialog.unmount();
  });
});
