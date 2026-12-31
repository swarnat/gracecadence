<script setup lang="ts">
import { computed, ref } from "vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import type { ButtonAttrs } from "./elements";
import { linkAddress } from "./link-address";

/** Asks for the address of a link, and for the label of a button. */
const props = defineProps<{
  address?: string;
  /** Asks for a label as well. */
  label?: string;
  removable?: boolean;
}>();
const emit = defineEmits<{
  save: [link: ButtonAttrs];
  remove: [];
  close: [];
}>();
const typed = ref(props.address ?? "");
const text = ref(props.label ?? "");
const href = computed(() => linkAddress(typed.value));
const invalid = computed(() => !!typed.value.trim() && !href.value);
function save() {
  if (href.value) emit("save", { href: href.value, label: text.value.trim() });
}
</script>

<template>
  <FormDialog model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>
          {{ $t(label === undefined ? "richText.link" : "richText.button") }}
        </h2>
        <label v-if="label !== undefined" class="field"
          >{{ $t("richText.buttonLabel") }}
          <input v-model="text" maxlength="80" required autofocus
        /></label>
        <label class="field"
          >{{ $t("richText.address") }}
          <input
            v-model="typed"
            inputmode="url"
            maxlength="2000"
            required
            :autofocus="label === undefined"
            :aria-invalid="invalid"
          />
          <small>{{ $t("richText.addressHint") }}</small>
        </label>
        <p v-if="invalid" class="error" role="alert">
          {{ $t("richText.invalidAddress") }}
        </p>
        <FormActions
          :label="$t('richText.apply')"
          :disabled="!href"
          cancelable
          @cancel="emit('close')"
        >
          <q-btn
            v-if="removable"
            flat
            no-caps
            color="negative"
            :label="$t('richText.removeLink')"
            @click="emit('remove')"
          />
        </FormActions>
      </form>
    </q-card>
  </FormDialog>
</template>
