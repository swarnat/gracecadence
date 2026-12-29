import {
  pluginInput,
  pluginTarget,
  pluginResult,
} from "@gemeinde/contracts/administration";
import { Controller, Get, Inject, Post } from "@nestjs/common";
import type { z } from "zod";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { features } from "./config";
import { enabledModules } from "./plugin-api";
import { AccountSetup, Contract, Current, Input, ApiSession } from "./http";
@ApiSession()
@Controller("api")
export class ExtensionsController {
  constructor(
    @Inject(COMMAND_REGISTRY) private readonly registry: CommandRegistry,
  ) {}
  @Get("features")
  @AccountSetup()
  @Contract({ response: enabledModules, summary: "Aktive Funktionsbereiche" })
  modules() {
    return features.modules;
  }

  @Post("plugins/:plugin/:action")
  @Contract({
    params: pluginTarget,
    body: pluginInput,
    response: pluginResult,
    summary: "Lokale Plugin-Aktion ausführen",
  })
  plugin(
    @Current() actor: Actor,
    @Input("params") target: z.infer<typeof pluginTarget>,
    @Input("body") input: z.infer<typeof pluginInput>,
  ) {
    return this.registry.execute(actor, {
      name: "plugins.execute.v1",
      ...target,
      input,
    });
  }
}
