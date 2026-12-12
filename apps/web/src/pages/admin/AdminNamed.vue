<script setup lang="ts">
import { api, result } from "../../api";
import Feedback from "../../components/Feedback.vue";
import NamedRecords from "../../components/NamedRecords.vue";
import { useSession } from "../../session";
import { useTask } from "../../task";
import { useAdminStore, type NamedResource } from "./store";

const props = defineProps<{ resource: NamedResource }>();
const session = useSession();
const store = useAdminStore();
const { run, error, busy, notice } = useTask();
void run(() => store.ensure(props.resource).then(() => undefined));

type Body = { name: string } | { archived: boolean };
async function write(body: Body, id?: string) {
  const resource = props.resource;
  if (resource === "service-categories") {
    if (id)
      await result(
        api.PATCH("/api/service-categories/{id}", {
          params: { path: { id } },
          body,
        }),
      );
    else if ("name" in body)
      await result(api.POST("/api/service-categories", { body }));
  } else if (id)
    await result(
      api.PATCH("/api/admin/directory/{resource}/{id}", {
        params: { path: { resource, id } },
        body,
      }),
    );
  else if ("name" in body)
    await result(
      api.POST("/api/admin/directory/{resource}", {
        params: { path: { resource } },
        body,
      }),
    );
}
function change(body: Body, id?: string) {
  return run(async () => {
    await write(body, id);
    await store.reload(props.resource);
  }, "common.saved");
}
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <NamedRecords
    :records="store.names[resource]"
    :writable="!session.readOnly"
    :busy="busy"
    :save="(name, id) => change({ name }, id)"
    :archive="(id, archived) => change({ archived }, id)"
  />
</template>
