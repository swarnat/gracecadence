import type { Principal } from "@gemeinde/foundation";

type MessagingPermission = "settings.manage" | "mail.template.manage";

/** What a person may do with mail templates and the delivery status. */
type MessagingActor = {
  simulation: boolean;
  canManageTemplates: boolean;
  canListTemplates: boolean;
  canSeeDeliveryStatus: boolean;
};

/**
 * Template managers and everyone who may send mail in some scope can pick a
 * template; only settings managers see the delivery status.
 */
export function messagingActor(
  principal: Principal<MessagingPermission>,
  canSendSomewhere: boolean,
): MessagingActor {
  const canManageTemplates = principal.allows("mail.template.manage");
  return {
    simulation: principal.simulation,
    canManageTemplates,
    canListTemplates: canSendSomewhere || canManageTemplates,
    canSeeDeliveryStatus: principal.allows("settings.manage"),
  };
}
