<script setup lang="ts">
import type { Member } from "../../types";

defineProps<{
  members: Member[];
  /** Shows the actions column for changing memberships. */
  manageable: boolean;
  /** Adds the state column of the membership history. */
  history?: boolean;
}>();
const emit = defineEmits<{ edit: [member: Member, leave: boolean] }>();
</script>

<template>
  <table>
    <thead>
      <tr>
        <th>{{ $t("common.name") }}</th>
        <th>{{ $t("group.role") }}</th>
        <th v-if="history">{{ $t("group.state") }}</th>
        <th>{{ $t("group.validFrom") }}</th>
        <th>{{ $t("group.validTo") }}</th>
        <th v-if="manageable" :class="{ 'no-print': !history }"></th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="item in members" :key="item.id">
        <td>{{ item.person.firstName }} {{ item.person.lastName }}</td>
        <td>{{ item.role.name }}</td>
        <td v-if="history">{{ $t("state." + item.state) }}</td>
        <td>{{ item.validFrom }}</td>
        <td>{{ item.validTo ?? "—" }}</td>
        <td v-if="manageable" :class="{ 'no-print': !history }">
          <q-btn
            v-if="history"
            flat
            no-caps
            :label="$t('group.change')"
            @click="emit('edit', item, false)"
          />
          <div v-else class="actions">
            <q-btn
              flat
              no-caps
              :label="$t('group.change')"
              @click="emit('edit', item, false)"
            /><q-btn
              flat
              no-caps
              :label="$t('group.end')"
              @click="emit('edit', item, true)"
            />
          </div>
        </td>
      </tr>
    </tbody>
  </table>
</template>
