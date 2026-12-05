<script setup lang="ts">
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { dateTime } from "../date";
defineProps<{ entries: z.infer<typeof dto.audit>[] }>();
</script>

<template>
  <div class="table-scroll">
    <p v-if="!entries.length" class="muted">{{ $t("common.empty") }}</p>
    <table v-else>
      <thead>
        <tr>
          <th>{{ $t("common.date") }}</th>
          <th>{{ $t("admin.actor") }}</th>
          <th>{{ $t("admin.entity") }}</th>
          <th>{{ $t("admin.operation") }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="entry in entries" :key="entry.id">
          <td>{{ dateTime(entry.at) }}</td>
          <td>
            {{
              entry.actorHidden
                ? $t("person.actorHidden")
                : (entry.actor ?? entry.actorId ?? $t("person.system"))
            }}
          </td>
          <td>
            {{ entry.model }}<br /><small>{{ entry.recordId }}</small>
          </td>
          <td>
            <details>
              <summary>{{ entry.operation }}</summary>
              <p>{{ $t("person.before") }}</p>
              <pre>{{ JSON.stringify(entry.before, null, 2) }}</pre>
              <p>{{ $t("person.after") }}</p>
              <pre>{{ JSON.stringify(entry.after, null, 2) }}</pre>
            </details>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
