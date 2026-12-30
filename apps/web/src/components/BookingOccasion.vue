<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../api";
import { useSession } from "../session";
import { useTask } from "../task";
import type { BookingNote, BookingView } from "../types";
import BookingNoteFields from "./BookingNoteFields.vue";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import FormDialog from "./FormDialog.vue";

/**
 * What a booking is for, for whom and by whom, as far as the server tells.
 * The note of a booking by hand can be changed here.
 */
const props = defineProps<{ booking: BookingView }>();
const emit = defineEmits<{ saved: [] }>();
const session = useSession();
const { run, busy, error } = useTask();
const editing = ref<BookingNote>();

function save() {
  const body = editing.value;
  if (!body) return;
  return run(async () => {
    await result(
      api.PATCH("/api/resources/bookings/{id}/note", {
        params: { path: { id: props.booking.id } },
        body,
      }),
    );
    editing.value = undefined;
    emit("saved");
  });
}
</script>

<template>
  <div class="occasion">
    <p v-if="booking.occasion">
      {{ booking.occasion.title
      }}<template v-if="booking.occasion.groupName">
        · {{ booking.occasion.groupName }}</template
      >
    </p>
    <p v-if="booking.bookedFor">
      {{ $t("resources.bookedFor", { name: booking.bookedFor }) }}
    </p>
    <p v-if="booking.requestedBy" class="muted">
      {{ $t("resources.requestedBy", { name: booking.requestedBy }) }}
    </p>
    <q-btn
      v-if="booking.note && !session.readOnly"
      flat
      dense
      no-caps
      color="primary"
      :label="
        $t(booking.note.purpose ? 'resources.editNote' : 'resources.addNote')
      "
      @click="editing = { ...booking.note }"
    />
    <FormDialog
      :busy="busy"
      :model-value="!!editing"
      @update:model-value="editing = undefined"
    >
      <q-card v-if="editing" class="dialog-panel">
        <form class="stack" @submit.prevent="save">
          <h2>{{ $t("resources.noteTitle") }}</h2>
          <Feedback :error="error" :busy="busy" />
          <BookingNoteFields v-model="editing" :chosen="booking.bookedFor" />
          <FormActions
            :label="$t('common.save')"
            :busy="busy"
            cancelable
            @cancel="editing = undefined"
          />
        </form>
      </q-card>
    </FormDialog>
  </div>
</template>

<style scoped>
.occasion {
  overflow-wrap: anywhere;
}
</style>
