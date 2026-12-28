<script setup lang="ts">
/** What a registration asks for without any configured field. */
defineProps<{
  /** Whether the offer has age limits. */
  aged: boolean;
  /** Whether participants choose between several roles. */
  choosesRole: boolean;
}>();
</script>

<template>
  <section class="stack" :aria-label="$t('offers.fields.standard.title')">
    <h3>{{ $t("offers.fields.standard.title") }}</h3>
    <p class="muted">{{ $t("offers.fields.standard.hint") }}</p>
    <ul>
      <li>
        <strong>{{ $t("offers.fields.standard.name") }}:</strong>
        {{ $t("offers.fields.standard.nameRule") }}
      </li>
      <li>
        <strong>{{ $t("guest.email") }}:</strong>
        {{ $t("offers.fields.standard.emailRule") }}
      </li>
      <li>
        <strong>{{ $t("offers.fields.standard.phone") }}:</strong>
        {{ $t("offers.fields.standard.phoneRule") }}
      </li>
      <li>
        <strong>{{ $t("guest.birthDate") }}:</strong>
        {{
          $t(
            aged
              ? "offers.fields.standard.birthDateRule"
              : "offers.fields.standard.noBirthDate",
          )
        }}
      </li>
      <li v-if="choosesRole">
        <strong>{{ $t("registrations.role") }}:</strong>
        {{ $t("offers.fields.standard.roleRule") }}
      </li>
    </ul>
    <p class="muted">{{ $t("offers.fields.standard.recorded") }}</p>
  </section>
</template>

<style scoped>
h3,
p,
ul {
  margin: 0;
}
ul {
  padding-left: var(--space-5);
}
</style>
