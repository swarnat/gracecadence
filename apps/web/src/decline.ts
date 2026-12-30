import { useI18n } from "vue-i18n";
import { useConfirm } from "./confirm";
import { dateTime } from "./date";

type Service = { serviceName: string; startsAt: string };

/** Questions before somebody turns down a service or a swap. */
export function useConfirmDecline() {
  const { t } = useI18n();
  const confirm = useConfirm();
  const values = ({ serviceName, startsAt }: Service) => ({
    service: serviceName,
    date: dateTime(startsAt),
  });
  return {
    confirmDecline: (service: Service) =>
      confirm({
        title: t("service.declineTitle"),
        message: t("service.declineMessage", values(service)),
        action: t("service.decline"),
        cancel: t("common.back"),
        danger: true,
      }),
    confirmDeclineSwap: (service: Service) =>
      confirm({
        title: t("swap.declineTitle"),
        message: t("swap.declineMessage", values(service)),
        action: t("swap.decline"),
        cancel: t("common.back"),
        danger: true,
      }),
  };
}
