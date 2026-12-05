<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import {
  addDays,
  berlinDay,
  berlinTime,
  calendarRange,
  dateTime,
  berlinMidnight,
  fromBerlin,
  noon,
} from "../date";
import { useSession } from "../session";
import { useTask } from "../task";

type Resource = z.infer<typeof dto.resourceView>;
type Booking = z.infer<typeof dto.bookingView>;
const { t } = useI18n();
const session = useSession();
const { run, busy, error, notice } = useTask();
const owns = computed(() => !session.actor?.simulation);
const campus = ref("");
const kind = ref<z.infer<typeof dto.resourceKind> | "">("");
const day = ref(berlinDay());
const week = ref(false);
const approvals = ref(false);
const resources = ref<Resource[]>([]);
const managed = ref<Resource[]>([]);
const bookable = ref<Resource[]>([]);
const bookings = ref<Booking[]>([]);
const campuses = ref<{ id: string; name: string }[]>([]);
const options = ref<z.infer<typeof dto.resourceOptions>>({
  campuses: [],
  venues: [],
  groups: [],
});
const editing = ref<z.infer<typeof dto.resourceInput> & { id?: string }>();
const book = ref<{ id: string; start: string; end: string }>();
const availability = ref<boolean>();
const deciding = ref<Booking>();
const reason = ref("");
const period = computed(() =>
  week.value
    ? calendarRange(day.value, false)
    : {
        from: berlinMidnight(day.value),
        to: berlinMidnight(addDays(day.value, 1)),
      },
);
const activeRange = computed(() => ({
  startsAt: period.value.from,
  endsAt: period.value.to,
}));
const weekDays = computed(() => calendarRange(day.value, false).days);
const weekday = new Intl.DateTimeFormat("de-DE", {
  weekday: "short",
  day: "numeric",
  month: "numeric",
  timeZone: "UTC",
});
function bookingsOn(resourceId: string, date: string) {
  const start = berlinMidnight(date);
  const end = berlinMidnight(addDays(date, 1));
  return bookings.value.filter(
    (entry) =>
      entry.resourceId === resourceId &&
      entry.startsAt < end &&
      entry.endsAt > start,
  );
}
let version = 0;
async function load() {
  const request = ++version;
  const filter = {
    campusId: campus.value || undefined,
    kind: kind.value || undefined,
  };
  const [visible, booking, manage, available] = await Promise.all([
    result(api.GET("/api/resources", { params: { query: filter } })),
    result(
      api.GET("/api/resources/bookings", {
        params: {
          query: {
            ...activeRange.value,
            ...filter,
            approvals: approvals.value ? "true" : undefined,
          },
        },
      }),
    ),
    session.has("resource.manage")
      ? result(
          api.GET("/api/resources", {
            params: { query: { ...filter, purpose: "manage" } },
          }),
        )
      : [],
    session.has("resource.book")
      ? result(
          api.GET("/api/resources", {
            params: { query: { ...filter, purpose: "book" } },
          }),
        )
      : [],
  ]);
  if (request !== version) return;
  resources.value = visible;
  bookings.value = booking;
  managed.value = manage;
  bookable.value = available;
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
watch(
  () => [book.value?.id, book.value?.start, book.value?.end],
  () => {
    availability.value = undefined;
  },
);

function openResource(resource?: Resource) {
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
function saveResource() {
  return run(async () => {
    if (!editing.value) return;
    const { id, ...draft } = editing.value;
    const body = dto.resourceInput.parse({
      ...draft,
      approvalGroupId: draft.mode === "APPROVAL" ? draft.approvalGroupId : null,
      venueId: draft.kind === "ROOM" ? draft.venueId : null,
    });
    if (id)
      await result(
        api.PATCH("/api/resources/{id}", { params: { path: { id } }, body }),
      );
    else await result(api.POST("/api/resources", { body }));
    editing.value = undefined;
    await load();
  }, "common.saved");
}
function archive(id: string) {
  return run(async () => {
    await result(
      api.PATCH("/api/resources/{id}/archive", { params: { path: { id } } }),
    );
    editing.value = undefined;
    await load();
  }, "common.saved");
}
function openBooking(id?: string) {
  book.value = {
    id: id ?? bookable.value[0]?.id ?? "",
    start: day.value + "T10:00",
    end: day.value + "T11:00",
  };
}
function draftBooking() {
  if (!book.value) throw new Error(t("common.failed"));
  const startsAt = fromBerlin(book.value.start);
  const endsAt = fromBerlin(book.value.end);
  if (!startsAt || !endsAt || startsAt >= endsAt)
    throw new Error(t("calendar.timeInvalid"));
  return { resourceId: book.value.id, startsAt, endsAt };
}
function check() {
  return run(async () => {
    const response = await result(
      api.POST("/api/resources/availability", { body: draftBooking() }),
    );
    availability.value = response.conflicts.length === 0;
  });
}
function send() {
  return run(async () => {
    await result(api.POST("/api/resources/bookings", { body: draftBooking() }));
    book.value = undefined;
    await load();
  }, "common.saved");
}
function decide(booking: Booking, status: "CONFIRMED" | "REJECTED") {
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
            v-for="entry in dto.resourceKind.options"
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
        <div v-if="week" class="resource-week">
          <section
            v-for="date in weekDays"
            :key="date"
            class="resource-day"
            :class="{
              'resource-day--empty': !bookingsOn(resource.id, date).length,
            }"
          >
            <h3>{{ weekday.format(noon(date)) }}</h3>
            <div
              v-for="entry in bookingsOn(resource.id, date)"
              :key="entry.id"
              class="resource-booking stack"
            >
              <span
                >{{
                  berlinDay(entry.startsAt) < date
                    ? "00:00"
                    : berlinTime(entry.startsAt)
                }}
                –
                {{
                  berlinDay(entry.endsAt) > date
                    ? "24:00"
                    : berlinTime(entry.endsAt)
                }}</span
              >
              <span
                :class="[
                  'pill',
                  entry.status === 'CONFIRMED' ? 'ACCEPTED' : 'REQUESTED',
                ]"
                >{{ $t("resources." + entry.status) }}</span
              >
            </div>
          </section>
        </div>
        <article
          v-for="entry in (week ? [] : bookings).filter(
            (item) => item.resourceId === resource.id,
          )"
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
        <p
          v-if="!bookings.some(({ resourceId }) => resourceId === resource.id)"
          class="muted"
        >
          {{ $t("resources.noBookings") }}
        </p>
      </section>
      <section
        v-for="resource in managed.filter(
          (item) => !resources.some(({ id }) => id === item.id),
        )"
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
  <q-dialog :model-value="!!editing" @update:model-value="editing = undefined"
    ><q-card v-if="editing" class="dialog-panel stack">
      <form class="stack" @submit.prevent="saveResource">
        <h2>{{ $t(editing.id ? "common.edit" : "resources.add") }}</h2>
        <Feedback :busy="busy" :error="error" />
        <label class="field"
          >{{ $t("common.name")
          }}<input v-model="editing.name" maxlength="150" required
        /></label>
        <label class="field"
          >{{ $t("resources.campus")
          }}<select
            v-model="editing.campusId"
            required
            @change="
              editing.venueId = null;
              editing.approvalGroupId = null;
            "
          >
            <option
              v-for="entry in options.campuses"
              :key="entry.id"
              :value="entry.id"
            >
              {{ entry.name }}
            </option>
          </select></label
        >
        <label class="field"
          >{{ $t("resources.kind")
          }}<select v-model="editing.kind">
            <option
              v-for="entry in dto.resourceKind.options"
              :key="entry"
              :value="entry"
            >
              {{ $t("resources." + entry) }}
            </option>
          </select></label
        >
        <label class="field"
          >{{ $t("resources.mode")
          }}<select v-model="editing.mode">
            <option value="DIRECT">{{ $t("resources.DIRECT") }}</option>
            <option value="APPROVAL">{{ $t("resources.APPROVAL") }}</option>
          </select></label
        >
        <label v-if="editing.mode === 'APPROVAL'" class="field"
          >{{ $t("resources.approvalGroup")
          }}<select v-model="editing.approvalGroupId" required>
            <option :value="null">{{ $t("common.choose") }}</option>
            <option
              v-for="entry in options.groups.filter(
                (item) => !item.campusId || item.campusId === editing?.campusId,
              )"
              :key="entry.id"
              :value="entry.id"
            >
              {{ entry.name }}
            </option>
          </select></label
        >
        <label v-if="editing.kind === 'ROOM'" class="field"
          >{{ $t("resources.venue")
          }}<select v-model="editing.venueId">
            <option :value="null">—</option>
            <option
              v-for="entry in options.venues.filter(
                (item) => item.campusId === editing?.campusId,
              )"
              :key="entry.id"
              :value="entry.id"
            >
              {{ entry.name }}
            </option>
          </select></label
        >
        <div class="actions">
          <q-btn
            type="submit"
            color="primary"
            no-caps
            :label="$t('common.save')"
            :disable="busy"
          /><q-btn
            flat
            no-caps
            :label="$t('common.cancel')"
            @click="editing = undefined"
          /><q-btn
            v-if="editing.id"
            flat
            no-caps
            :label="$t('common.archive')"
            @click="archive(editing.id)"
          />
        </div>
      </form> </q-card
  ></q-dialog>
  <q-dialog :model-value="!!book" @update:model-value="book = undefined"
    ><q-card v-if="book" class="dialog-panel stack">
      <form class="stack" @submit.prevent="send">
        <h2>{{ $t("resources.book") }}</h2>
        <Feedback :busy="busy" :error="error" />
        <label class="field"
          >{{ $t("resources.title")
          }}<select v-model="book.id" required>
            <option v-for="item in bookable" :key="item.id" :value="item.id">
              {{ item.name }}
            </option>
          </select></label
        >
        <label class="field"
          >{{ $t("calendar.begins")
          }}<input v-model="book.start" type="datetime-local" required
        /></label>
        <label class="field"
          >{{ $t("calendar.ends")
          }}<input v-model="book.end" type="datetime-local" required
        /></label>
        <p v-if="availability !== undefined" role="status">
          {{ $t(availability ? "resources.available" : "resources.conflicts") }}
        </p>
        <div class="actions">
          <q-btn
            outline
            color="primary"
            no-caps
            :label="$t('resources.availability')"
            :disable="busy"
            @click="check"
          /><q-btn
            type="submit"
            color="primary"
            no-caps
            :label="$t('resources.send')"
            :disable="busy"
          />
        </div>
      </form> </q-card
  ></q-dialog>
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
  border-top: 1px solid var(--border);
  padding-top: var(--space-2);
}
.resource-week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}
.resource-day {
  min-width: 0;
  padding: var(--space-2);
  overflow-wrap: anywhere;
}
.resource-day + .resource-day {
  border-inline-start: 1px solid var(--border);
}
@media (max-width: 820px) {
  .resource-week {
    display: block;
  }
  .resource-day + .resource-day {
    border-inline-start: 0;
  }
  .resource-day--empty {
    display: none;
  }
}
</style>
