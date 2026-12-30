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

/** Fields the person changed; after saving, their form is usually gone. */
const changed = new Set<Element>();
function remember({ target }: Event) {
  if (target instanceof Element) changed.add(target);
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
  >
    <slot />
  </q-dialog>
</template>
