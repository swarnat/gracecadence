<script setup lang="ts">
import { resourceKind } from "@gemeinde/contracts/resources";
import { computed, ref, watch } from "vue";
import { api, result } from "../api";
import BookingDialog from "../components/BookingDialog.vue";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import ResourceDialog from "../components/ResourceDialog.vue";
import ResourceWeek from "../components/ResourceWeek.vue";
import {
  addDays,
  berlinDay,
  berlinMidnight,
  calendarRange,
  dateTime,
} from "../date";
import { useLatest } from "../latest";
import { useSession } from "../session";
import { useTask } from "../task";
import type {
  BookingView,
  ResourceInput,
  ResourceKind,
  ResourceOptions,
  ResourceView,
} from "../types";
const session = useSession();
const { run, busy, error, notice } = useTask();
const owns = computed(() => !session.readOnly);
const campus = ref("");
const kind = ref<ResourceKind | "">("");
const day = ref(berlinDay());
const week = ref(false);
const approvals = ref(false);
const resources = ref<ResourceView[]>([]);
const managed = ref<ResourceView[]>([]);
const bookable = ref<ResourceView[]>([]);
const bookings = ref<BookingView[]>([]);
const campuses = ref<{ id: string; name: string }[]>([]);
const options = ref<ResourceOptions>({
  campuses: [],
  venues: [],
  groups: [],
});
const editing = ref<ResourceInput & { id?: string }>();
const book = ref<{ id: string; start: string; end: string }>();
const deciding = ref<BookingView>();
const reason = ref("");
const period = computed(() =>
  week.value
    ? calendarRange(day.value, false)
    : {
        from: berlinMidnight(day.value),
        to: berlinMidnight(addDays(day.value, 1)),
      },
);
const weekDays = computed(() => calendarRange(day.value, false).days);
const unlisted = computed(() =>
  managed.value.filter(
    (item) => !resources.value.some(({ id }) => id === item.id),
  ),
);
const bookingsOf = (resourceId: string) =>
  bookings.value.filter((entry) => entry.resourceId === resourceId);

const latest = useLatest((signal) => {
  const filter = {
    campusId: campus.value || undefined,
    kind: kind.value || undefined,
  };
  const listed = (purpose?: "manage" | "book") =>
    result(
      api.GET("/api/resources", {
        params: { query: { ...filter, purpose } },
        signal,
      }),
    );
  return Promise.all([
    listed(),
    result(
      api.GET("/api/resources/bookings", {
        params: {
          query: {
            startsAt: period.value.from,
            endsAt: period.value.to,
            ...filter,
            approvals: approvals.value ? "true" : undefined,
          },
        },
        signal,
      }),
    ),
    session.has("resource.manage") ? listed("manage") : [],
    session.has("resource.book") ? listed("book") : [],
  ]);
});
async function load() {
  const loaded = await latest.run();
  if (!loaded) return;
  [resources.value, bookings.value, managed.value, bookable.value] = loaded;
}
void run(async () => {
  campuses.value = (await result(api.GET("/api/directory"))).campuses;
  if (session.has("resource.manage"))
    options.value = await result(api.GET("/api/resources/options"));
  await load();
});
watch([campus, kind, day, week, approvals], () => {
  if (day.value) void run(load);
});

function openResource(resource?: ResourceView) {
  editing.value = resource
    ? { ...resource }
    : {
        name: "",
        campusId: campus.value || options.value.campuses[0]?.id || "",
        kind: "ROOM",
        mode: "DIRECT",
        approvalGroupId: null,
        venueId: null,
      };
}
function openBooking(id?: string) {
  book.value = {
    id: id ?? bookable.value[0]?.id ?? "",
    start: day.value + "T10:00",
    end: day.value + "T11:00",
  };
}
function decide(booking: BookingView, status: "CONFIRMED" | "REJECTED") {
  return run(async () => {
    await result(
      api.PATCH("/api/resources/bookings/{id}", {
        params: { path: { id: booking.id } },
        body: {
          status,
          reason: status === "REJECTED" ? reason.value : undefined,
        },
      }),
    );
    deciding.value = undefined;
    reason.value = "";
    await load();
  }, "common.saved");
}
</script>

<template>
  <PageHeading
    :title="$t('resources.title')"
    :summary="$t('resources.summary')"
  >
    <q-btn
      v-if="owns && bookable.length"
      outline
      color="primary"
      no-caps
      :label="$t('resources.book')"
      @click="openBooking()"
    />
    <q-btn
      v-if="owns && options.campuses.length"
      color="primary"
      no-caps
      :label="$t('resources.add')"
      @click="openResource()"
    />
  </PageHeading>
  <div class="stack">
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <div class="panel fields">
      <label class="field"
        >{{ $t("resources.campus")
        }}<select v-model="campus">
          <option value="">{{ $t("resources.allCampuses") }}</option>
          <option v-for="entry in campuses" :key="entry.id" :value="entry.id">
            {{ entry.name }}
          </option>
        </select></label
      >
      <label class="field"
        >{{ $t("resources.kind")
        }}<select v-model="kind">
          <option value="">{{ $t("resources.allKinds") }}</option>
          <option
            v-for="entry in resourceKind.options"
            :key="entry"
            :value="entry"
          >
            {{ $t("resources." + entry) }}
          </option>
        </select></label
      >
      <label class="field"
        >{{ $t("resources.day") }}<input v-model="day" type="date" required
      /></label>
      <q-btn-toggle
        v-model="week"
        class="segmented-control"
        no-caps
        unelevated
        toggle-color="primary"
        :options="[
          { label: $t('resources.day'), value: false },
          { label: $t('resources.week'), value: true },
        ]"
      />
      <label v-if="session.has('resource.approve')" class="check"
        ><input v-model="approvals" type="checkbox" />
        {{ $t("resources.pending") }}</label
      >
    </div>
    <section v-if="approvals" class="panel stack">
      <h2>{{ $t("resources.pending") }}</h2>
      <p v-if="!bookings.length" class="muted">
        {{ $t("resources.noPending") }}
      </p>
      <article
        v-for="entry in bookings"
        :key="entry.id"
        class="toolbar resource-booking"
      >
        <p>
          <strong>{{ entry.resourceName }}</strong><br />{{
            dateTime(entry.startsAt)
          }}
          – {{ dateTime(entry.endsAt) }}
        </p>
        <div v-if="owns" class="actions">
          <q-btn
            outline
            no-caps
            color="primary"
            :label="$t('resources.confirm')"
            @click="decide(entry, 'CONFIRMED')"
          />
          <q-btn
            flat
            no-caps
            :label="$t('resources.reject')"
            @click="
              deciding = entry;
              reason = '';
            "
          />
        </div>
      </article>
    </section>
    <template v-else>
      <p
        v-if="!resources.length && !managed.length && !busy"
        class="panel muted"
      >
        {{ $t("resources.empty") }}
      </p>
      <section
        v-for="resource in resources"
        :key="resource.id"
        class="panel stack"
      >
        <div class="toolbar">
          <div>
            <h2>{{ resource.name }}</h2>
            <p class="muted">
              {{ $t("resources." + resource.kind) }} ·
              {{ $t("resources." + resource.mode) }}
            </p>
          </div>
          <div v-if="owns" class="actions">
            <q-btn
              v-if="resource.canBook"
              flat
              no-caps
              :label="$t('resources.book')"
              @click="openBooking(resource.id)"
            /><q-btn
              v-if="resource.canManage"
              outline
              color="primary"
              no-caps
              :label="$t('common.edit')"
              @click="openResource(resource)"
            />
          </div>
        </div>
        <ResourceWeek
          v-if="week"
          :days="weekDays"
          :bookings="bookingsOf(resource.id)"
        />
        <article
          v-for="entry in week ? [] : bookingsOf(resource.id)"
          :key="entry.id"
          class="toolbar resource-booking"
        >
          <span
            >{{ dateTime(entry.startsAt) }} – {{ dateTime(entry.endsAt) }}</span
          ><span
            :class="[
              'pill',
              entry.status === 'CONFIRMED' ? 'ACCEPTED' : 'REQUESTED',
            ]"
            >{{ $t("resources." + entry.status) }}</span
          >
        </article>
        <p v-if="!bookingsOf(resource.id).length" class="muted">
          {{ $t("resources.noBookings") }}
        </p>
      </section>
      <section
        v-for="resource in unlisted"
        :key="resource.id"
        class="panel toolbar"
      >
        <h2>{{ resource.name }}</h2>
        <q-btn
          v-if="owns"
          outline
          color="primary"
          no-caps
          :label="$t('common.edit')"
          @click="openResource(resource)"
        />
      </section>
    </template>
  </div>
  <ResourceDialog
    v-model="editing"
    :options="options"
    @saved="run(load, 'common.saved')"
  />
  <BookingDialog
    v-model="book"
    :bookable="bookable"
    @saved="run(load, 'common.saved')"
  />
  <q-dialog :model-value="!!deciding" @update:model-value="deciding = undefined"
    ><q-card v-if="deciding" class="dialog-panel stack">
      <form class="stack" @submit.prevent="decide(deciding, 'REJECTED')">
        <h2>{{ $t("resources.reject") }}</h2>
        <Feedback :error="error" /><label class="field"
          >{{ $t("resources.reason")
          }}<textarea v-model="reason" maxlength="300" required /></label
        ><q-btn
          type="submit"
          color="primary"
          no-caps
          :label="$t('resources.reject')"
          :disable="busy"
        />
      </form> </q-card
  ></q-dialog>
</template>
<style scoped>
.resource-booking {
  border-top: 1px solid var(--line);
  padding-top: var(--space-2);
}
</style>
