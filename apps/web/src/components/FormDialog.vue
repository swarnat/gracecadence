<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useConfirm } from "../confirm";

/**
 * Dialog for forms. A click beside it or the Escape key closes it only after
 * a question, once something was entered. "Abbrechen" and saving close it
 * through the model without a question.
 */
const open = defineModel<boolean>({ required: true });
/** Keeps the dialog open, for example while saving. */
const props = defineProps<{ busy?: boolean }>();
const { t } = useI18n();
const confirm = useConfirm();

/** What the person changed; after saving, the form is usually gone. */
const changed = new Set<Element>();
function remember({ target }: Event) {
  if (target instanceof Element) changed.add(target);
}
/** Buttons in a form add, move or remove something, unless they end it. */
function rememberButton({ target }: Event) {
  if (!(target instanceof Element)) return;
  const button = target.closest("button[type=button]");
  const form = button?.closest("form");
  if (form && !button?.closest("[data-form-actions]")) changed.add(form);
}

async function close() {
  if (props.busy) return;
  const unsaved = [...changed].some((field) => field.isConnected);
  if (
    unsaved &&
    !(await confirm({
      title: t("common.discardTitle"),
      message: t("common.discardMessage"),
      action: t("common.discard"),
      cancel: t("common.keepEditing"),
      danger: true,
    }))
  )
    return;
  open.value = false;
}
</script>

<template>
  <q-dialog
    :model-value="open"
    @update:model-value="close"
    @before-show="changed.clear()"
    @input="remember"
    @change="remember"
    @click.capture="rememberButton"
  >
    <slot />
  </q-dialog>
</template>
