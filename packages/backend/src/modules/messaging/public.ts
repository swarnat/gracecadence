export {
  changeMailTemplate,
  queueMailMessage,
  listEligibleRecipients,
  listMailTemplates,
  getMailDeliveryStatus,
  type TemplateTransaction,
  type MessageTransaction,
} from "./application/use-cases.js";
export { messagingActor } from "./application/capabilities.js";
export { fillTemplate, missingFields } from "./domain/template.js";
