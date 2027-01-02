<script setup lang="ts">
import { ref, watch } from "vue";
import type { Image } from "../../types";
import FormActions from "../FormActions.vue";
import ImageLibrary from "./ImageLibrary.vue";

/** Chooses images from the folder of a group, or uploads new ones there. */
const props = defineProps<{
  groupId: string;
  /** Takes the first click as the choice. */
  single?: boolean;
}>();
const emit = defineEmits<{ choose: [images: Image[]]; close: [] }>();
const chosen = ref<Image[]>([]);
watch(chosen, (images) => {
  if (props.single && images.length) emit("choose", images);
});
</script>

<template>
  <q-dialog
    model-value
    :aria-label="$t('richText.chooseImages')"
    @update:model-value="emit('close')"
  >
    <q-card class="dialog-panel dialog-panel--wide stack">
      <h2>{{ $t("richText.chooseImages") }}</h2>
      <p v-if="!single" class="muted">{{ $t("richText.chooseHint") }}</p>
      <ImageLibrary v-model:chosen="chosen" :group-id="groupId" />
      <FormActions
        v-if="!single"
        submit-type="button"
        :label="
          chosen.length > 1
            ? $t('richText.insertGallery', { count: chosen.length })
            : $t('richText.insertImage')
        "
        :disabled="!chosen.length"
        cancelable
        @cancel="emit('close')"
        @submit="emit('choose', chosen)"
      />
      <q-btn
        v-else
        flat
        no-caps
        :label="$t('common.cancel')"
        @click="emit('close')"
      />
    </q-card>
  </q-dialog>
</template>
