import { useI18n } from "vue-i18n";
import { api, result } from "./api";
import { useConfirm } from "./confirm";

/** Withdrawing an assignment from a position, with the confirmation question. */
export function useWithdrawPosition() {
  const { t } = useI18n();
  const confirm = useConfirm();
  return {
    confirmWithdraw: () =>
      confirm({
        title: t("service.withdrawTitle"),
        message: t("service.withdrawMessage"),
        action: t("service.withdrawAction"),
        danger: true,
      }),
    withdrawPosition: (positionId: string) =>
      result(
        api.POST("/api/positions/{id}/withdraw", {
          params: { path: { id: positionId } },
        }),
      ),
  };
}
