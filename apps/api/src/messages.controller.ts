import {
  lettersInput,
  messagePreview,
  messagePreviewInput,
  sentMessageDetails,
  sentMessageList,
  sentMessagesQuery,
} from "@gemeinde/contracts/messaging";
import { idParam } from "@gemeinde/contracts/scalars";
import {
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  StreamableFile,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { z } from "zod";
import type { Actor } from "./access";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

/** Preview and log of mails to people, and printed letters. */
@ApiTags("Nachrichten")
@ApiSession()
@Controller("api/mail")
export class MessagesController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
  ) {}

  @Post("preview")
  @HttpCode(200)
  @Contract({
    body: messagePreviewInput,
    response: messagePreview,
    summary: "Nachricht für eine Person ausgefüllt anzeigen",
  })
  preview(
    @Current() actor: Actor,
    @Input("body") input: z.infer<typeof messagePreviewInput>,
  ) {
    return this.queries.execute(actor, {
      name: "mail-messages.preview.v1",
      input,
    });
  }

  @Get("messages")
  @Contract({
    query: sentMessagesQuery,
    response: sentMessageList,
    summary: "Eigene Nachrichten und Serienbriefe auflisten",
  })
  list(
    @Current() actor: Actor,
    @Input("query") filter: z.infer<typeof sentMessagesQuery>,
  ) {
    return this.queries.execute(actor, {
      name: "mail-messages.list.v1",
      filter,
    });
  }

  @Get("messages/:id")
  @Contract({
    params: idParam,
    response: sentMessageDetails,
    summary: "Empfänger einer eigenen Nachricht mit Stand der Zustellung",
  })
  get(@Current() actor: Actor, @Input("params") { id }: Input<typeof idParam>) {
    return this.queries.execute(actor, {
      name: "mail-messages.get.v1",
      messageId: id,
    });
  }

  @Post("letters")
  @Contract({
    body: lettersInput,
    response: idParam,
    code: 201,
    summary: "Serienbriefe als PDF erstellen lassen",
  })
  letters(
    @Current() actor: Actor,
    @Input("body") input: z.infer<typeof lettersInput>,
  ) {
    return this.commands.execute(actor, { name: "letters.queue.v1", input });
  }

  @Get("letters/:id/serienbriefe.pdf")
  @Header("Content-Disposition", 'attachment; filename="serienbriefe.pdf"')
  @Header("Cache-Control", "no-store")
  @Contract({
    params: idParam,
    response: "pdf-file",
    summary: "Eigene Serienbriefe herunterladen",
  })
  async file(
    @Current() actor: Actor,
    @Input("params") { id }: Input<typeof idParam>,
  ) {
    const content = await this.queries.execute(actor, {
      name: "letters.get-file.v1",
      messageId: id,
    });
    return new StreamableFile(content, { type: "application/pdf" });
  }
}
