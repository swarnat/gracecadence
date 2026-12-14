import { describe, expect, it } from "vitest";
import { messagingActor } from "./capabilities.js";

const principal = (...granted: string[]) => ({
  simulation: false,
  allows: (permission: string) => granted.includes(permission),
});

describe("messagingActor", () => {
  it("lets template managers and senders list templates", () => {
    expect(messagingActor(principal("mail.template.manage"), false)).toEqual({
      simulation: false,
      canManageTemplates: true,
      canListTemplates: true,
      canSeeDeliveryStatus: false,
    });
    expect(messagingActor(principal(), true)).toMatchObject({
      canManageTemplates: false,
      canListTemplates: true,
    });
    expect(messagingActor(principal(), false).canListTemplates).toBe(false);
  });

  it("shows the delivery status to settings managers only", () => {
    expect(
      messagingActor(principal("settings.manage"), false).canSeeDeliveryStatus,
    ).toBe(true);
    expect(
      messagingActor(principal("mail.template.manage"), true)
        .canSeeDeliveryStatus,
    ).toBe(false);
  });
});
