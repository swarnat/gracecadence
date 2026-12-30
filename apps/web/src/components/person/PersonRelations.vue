<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import type { PersonDetail } from "../../types";

type Relationship = PersonDetail["relationships"][number];
/** Family and other links between people, as part of the person's page. */
const props = defineProps<{
  personId: string;
  relationships: Relationship[];
  writable: boolean;
  /** Runs a change, then reloads the person. */
  change: (callback: () => Promise<void>) => Promise<void>;
}>();
const emit = defineEmits<{ link: [] }>();
const { t } = useI18n();
const confirm = useConfirm();

const nameOf = ({ person }: Relationship) =>
  [person.firstName, person.lastName].filter(Boolean).join(" ");

async function remove(item: Relationship) {
  const confirmed = await confirm({
    title: t("person.removeRelationTitle"),
    message: t("person.removeRelationMessage", { name: nameOf(item) }),
    action: t("common.remove"),
    danger: true,
  });
  if (!confirmed) return;
  await props.change(async () => {
    await result(
      api.PATCH("/api/people/{id}/relationships/{relationId}/archive", {
        params: { path: { id: props.personId, relationId: item.id } },
      }),
    );
  });
}
</script>

<template>
  <section class="panel stack">
    <div class="toolbar">
      <h2>{{ $t("person.relations") }}</h2>
      <q-btn
        v-if="writable"
        outline
        color="primary"
        no-caps
        :label="$t('person.link')"
        @click="emit('link')"
      />
    </div>
    <ul v-if="relationships.length">
      <li v-for="item in relationships" :key="item.id">
        {{ $t("person." + item.kind) }} ·
        <RouterLink :to="'/personen/' + item.person.id">{{
          nameOf(item)
        }}</RouterLink>
        <q-btn
          v-if="writable"
          flat
          no-caps
          :label="$t('common.remove')"
          @click="remove(item)"
        />
      </li>
    </ul>
    <p v-else class="muted">{{ $t("common.empty") }}</p>
  </section>
</template>
