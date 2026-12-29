<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import { useSession } from "../../session";
import type { CalendarMeeting, MeetingGroup } from "../../types";
import MeetingDialog from "../groups/MeetingDialog.vue";

/** Plans and changes group meetings from the calendar. */
const emit = defineEmits<{ saved: [created: boolean] }>();
const session = useSession();
const groups = ref<MeetingGroup[]>([]);
const open = ref<{
  group: MeetingGroup;
  meeting?: CalendarMeeting;
  proposed?: { startsAt: string; endsAt: string };
}>();

if (session.has("meeting.edit"))
  void result(api.GET("/api/meetings/groups"))
    .then((found) => {
      groups.value = found;
    })
    // Without the list only the button is missing; the calendar still works.
    .catch(() => undefined);

function edit(
  meeting: CalendarMeeting,
  proposed?: { startsAt: string; endsAt: string },
) {
  open.value = { group: meeting.group, meeting, proposed };
}
function saved() {
  const created = !open.value?.meeting;
  open.value = undefined;
  emit("saved", created);
}
defineExpose({ edit });
</script>

<template>
  <q-btn
    v-if="groups[0] && !session.readOnly"
    outline
    color="primary"
    no-caps
    :label="$t('meetings.new')"
    @click="open = { group: groups[0] }"
  />
  <MeetingDialog
    v-if="open"
    v-bind="open"
    :groups="open.meeting ? undefined : groups"
    @saved="saved"
    @close="open = undefined"
  />
</template>
