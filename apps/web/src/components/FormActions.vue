<script setup lang="ts">
/**
 * Actions at the end of a form or dialog in the order of the design system:
 * further actions, then "Abbrechen", then the main action.
 */
const props = withDefaults(
  defineProps<{
    /** Label of the main action. */
    label: string;
    busy?: boolean;
    disabled?: boolean;
    /** Shows "Abbrechen" before the main action. */
    cancelable?: boolean;
    cancelLabel?: string;
    /** Blocks "Abbrechen", for example while saving must not be interrupted. */
    cancelDisabled?: boolean;
    /** Destructive main action. */
    danger?: boolean;
    /** Secondary styling for a main action that is not the page's primary one. */
    outline?: boolean;
    /** "submit" submits the surrounding form; "button" only emits submit. */
    submitType?: "submit" | "button";
  }>(),
  { submitType: "submit", cancelLabel: undefined },
);
const emit = defineEmits<{ cancel: []; submit: [] }>();
function submit() {
  if (props.submitType === "button") emit("submit");
}
</script>

<template>
  <div class="actions" data-form-actions>
    <slot />
    <q-btn
      v-if="cancelable"
      flat
      no-caps
      :label="cancelLabel ?? $t('common.cancel')"
      :disable="cancelDisabled"
      @click="emit('cancel')"
    />
    <q-btn
      :type="submitType"
      no-caps
      unelevated
      :outline="outline || danger"
      :color="danger ? 'negative' : 'primary'"
      :label="label"
      :disable="busy || disabled"
      @click="submit"
    />
  </div>
</template>
