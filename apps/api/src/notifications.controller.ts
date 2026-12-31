import {
  notificationPage,
  notificationSetting,
  notificationsFilter,
  notificationsReadInput,
  pushDevices,
  pushSubscriptionInput,
} from "@gemeinde/contracts/notifications";
import { idParam, ok } from "@gemeinde/contracts/scalars";
import { Controller, Delete, Get, Inject, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Benachrichtigungen")
@ApiSession()
@Controller("api/notifications")
export class NotificationsController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get()
  @Contract({
    query: notificationsFilter,
    response: notificationPage,
    summary: "Eigene Benachrichtigungen auflisten, die neuesten zuerst",
  })
  list(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof notificationsFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "notifications.list.v1",
      filter,
    });
  }

  @Patch("read")
  @Contract({
    body: notificationsReadInput,
    response: ok,
    summary: "Eigene Benachrichtigungen als gelesen markieren",
  })
  markRead(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof notificationsReadInput>,
  ) {
    return this.commands.execute(actor, {
      name: "notifications.mark-read.v1",
      input,
    });
  }

  @Get("devices")
  @Contract({
    response: pushDevices,
    summary: "Eigene Geräte auflisten, die Hinweise zeigen",
  })
  devices(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "notifications.list-devices.v1",
    });
  }

  @Post("devices")
  @Contract({
    body: pushSubscriptionInput,
    response: ok,
    code: 201,
    summary: "Hinweise auf einem Gerät zeigen",
  })
  subscribe(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof pushSubscriptionInput>,
  ) {
    return this.commands.execute(actor, {
      name: "notifications.subscribe-push.v1",
      input,
    });
  }

  @Delete("devices/:id")
  @Contract({
    params: idParam,
    response: ok,
    summary: "Hinweise auf einem Gerät beenden",
  })
  unsubscribe(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    return this.commands.execute(actor, {
      name: "notifications.unsubscribe-push.v1",
      subscriptionId: id,
    });
  }

  @Get("settings")
  @Contract({
    response: notificationSetting.array(),
    summary: "Auflisten, wann das Konto E-Mails wozu bekommt",
  })
  settings(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "notifications.list-settings.v1",
    });
  }

  @Patch("settings")
  @Contract({
    body: notificationSetting,
    response: ok,
    summary: "Festlegen, wann das Konto E-Mails wozu bekommt",
  })
  updateSetting(
    @Current() actor: Actor,
    @Input("body") input: Input<typeof notificationSetting>,
  ) {
    return this.commands.execute(actor, {
      name: "notifications.update-setting.v1",
      input,
    });
  }
}
