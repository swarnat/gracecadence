import { ref } from "vue";
import { useI18n } from "vue-i18n";

export function useTask() {
  const { t } = useI18n();
  const error = ref("");
  const busy = ref(false);
  const notice = ref("");
  let pending = 0;
  async function run(callback: () => Promise<void>, message = "") {
    if (pending++ === 0) {
      error.value = "";
      notice.value = "";
    }
    busy.value = true;
    try {
      await callback();
      if (message) notice.value = t(message);
    } catch (cause) {
      const failure =
        cause instanceof Error ? cause.message : t("common.failed");
      error.value = [error.value, failure].filter(Boolean).join(" · ");
    } finally {
      busy.value = --pending > 0;
    }
  }
  return { run, error, busy, notice };
}
