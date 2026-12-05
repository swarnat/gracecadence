import { setTimeout as sleep } from "node:timers/promises";
import { UseCaseError } from "@gemeinde/foundation";
import {
  QUERY_REGISTRY,
  type QueryRegistry,
  PUBLIC_QUERY_REGISTRY,
  type PublicQueryRegistry,
} from "./queries";
import {
  CREDENTIAL_COMMANDS,
  type CredentialCommands,
} from "./credential-commands";
import { COMMAND_REGISTRY, type CommandRegistry } from "./commands";
import { Controller, Get, Inject, Post, Req, Res } from "@nestjs/common";
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";
import { dto } from "@gemeinde/shared";
import type { Response } from "express";
import type { z } from "zod";
import { type Actor } from "./access";
import {
  clientAddress,
  Contract,
  Current,
  Input,
  Public,
  sessionCookie,
  type AppRequest,
} from "./http";
import { AppConfig, COOKIE } from "./config";

const failedSignInDuration = 1000;
@ApiTags("Konto")
@ApiCookieAuth(COOKIE)
@Controller("api/auth")
export class AuthController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly publicQueries: PublicQueryRegistry,
    @Inject(CREDENTIAL_COMMANDS)
    private readonly credentials: CredentialCommands,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
    private readonly config: AppConfig,
  ) {}

  @Public()
  @Post("login")
  @Contract({
    body: dto.credentials,
    response: dto.ok,
    code: 201,
    summary: "Anmelden",
  })
  async login(
    @Input("body") data: z.infer<typeof dto.credentials>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const started = performance.now();
    const { session, maxAge } = await this.credentials
      .execute(
        {
          ip: clientAddress(req),
          previousToken: sessionCookie(req, this.config.sessionCookie),
        },
        { name: "accounts.sign-in.v1", credentials: data },
      )
      .catch(async (error: unknown) => {
        // Every rejected sign-in takes the same minimum time, so the response
        // time does not reveal a correct password of an account with 2FA.
        if (error instanceof UseCaseError && error.code === "unauthorized")
          await sleep(
            Math.max(0, failedSignInDuration - (performance.now() - started)),
          );
        throw error;
      });
    res.cookie(this.config.sessionCookie, session, {
      ...this.cookieOptions(),
      maxAge,
    });
    return { ok: true };
  }

  @Public()
  @Post("logout")
  @Contract({ response: dto.ok, code: 201, summary: "Abmelden" })
  async logout(
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.credentials.execute(
      {
        ip: clientAddress(req),
        previousToken: sessionCookie(req, this.config.sessionCookie),
      },
      { name: "accounts.sign-out.v1" },
    );
    res.clearCookie(this.config.sessionCookie, this.cookieOptions());
    return { ok: true };
  }

  @Get("me")
  @Contract({
    response: dto.actor,
    summary: "Angemeldete Person und wirksame Rechte",
  })
  me(@Current() actor: Actor) {
    return this.queries.execute(actor, {
      name: "accounts.get-current-account.v1",
    });
  }

  @Public()
  @Get("password-policy")
  @Contract({
    response: dto.passwordPolicy,
    summary: "Mindestlänge für neue Passwörter",
  })
  passwordPolicy() {
    return this.publicQueries.execute(
      {},
      {
        name: "accounts.get-password-policy.v1",
      },
    );
  }

  @Public()
  @Post("reset-request")
  @Contract({
    body: dto.resetRequest,
    response: dto.ok,
    code: 201,
    summary: "Passwortlink anfordern",
  })
  async resetRequest(
    @Input("body") body: z.infer<typeof dto.resetRequest>,
    @Req() req: AppRequest,
  ) {
    await this.credentials.execute(
      { ip: clientAddress(req) },
      { name: "accounts.request-password-reset.v1", input: body },
    );
    return { ok: true };
  }

  @Public()
  @Post("reset")
  @Contract({
    body: dto.tokenPassword,
    response: dto.ok,
    code: 201,
    summary: "Passwort zurücksetzen",
  })
  async reset(
    @Input("body") body: z.infer<typeof dto.tokenPassword>,
    @Req() req: AppRequest,
  ) {
    await this.credentials.execute(
      { ip: clientAddress(req) },
      { name: "accounts.reset-password.v1", input: body },
    );
    return { ok: true };
  }

  @Public()
  @Post("accept-invitation")
  @Contract({
    body: dto.tokenPassword,
    response: dto.ok,
    code: 201,
    summary: "Einladung annehmen",
  })
  async accept(
    @Input("body") body: z.infer<typeof dto.tokenPassword>,
    @Req() req: AppRequest,
  ) {
    await this.credentials.execute(
      { ip: clientAddress(req) },
      { name: "accounts.accept-invitation.v1", input: body },
    );
    return { ok: true };
  }

  @Post("totp/setup")
  @Contract({
    body: dto.totpSetupInput,
    response: dto.totpSetup,
    code: 201,
    summary: "Zwei-Faktor-Einrichtung starten",
  })
  setup(
    @Current() actor: Actor,
    @Input("body") body: z.infer<typeof dto.totpSetupInput>,
  ) {
    return this.commands.execute(actor, {
      name: "accounts.start-totp-enrollment.v1",
      input: body,
    });
  }

  @Post("totp/confirm")
  @Contract({
    body: dto.totpCode,
    response: dto.recoveryCodes,
    code: 201,
    summary: "Zweiten Faktor bestätigen",
  })
  confirm(
    @Current() actor: Actor,
    @Input("body") body: z.infer<typeof dto.totpCode>,
  ) {
    return this.commands.execute(actor, {
      name: "accounts.confirm-totp-enrollment.v1",
      input: body,
    });
  }

  @Post("totp/disable")
  @Contract({
    body: dto.totpDisable,
    response: dto.ok,
    code: 201,
    summary: "Zweiten Faktor deaktivieren",
  })
  async disable(
    @Current() actor: Actor,
    @Input("body") body: z.infer<typeof dto.totpDisable>,
  ) {
    await this.commands.execute(actor, {
      name: "accounts.disable-totp.v1",
      input: body,
    });
    return { ok: true };
  }

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: this.config.secureCookies,
      sameSite: "lax" as const,
      path: "/",
    };
  }
}
