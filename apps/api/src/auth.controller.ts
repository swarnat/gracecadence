import {
  actor,
  credentials,
  passwordPolicy,
  recoveryCodes,
  resetRequest,
  tokenPassword,
  totpCode,
  totpDisable,
  totpSetup,
  totpSetupInput,
} from "@gemeinde/contracts/accounts";
import { ok } from "@gemeinde/contracts/scalars";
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
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { z } from "zod";
import { type Actor } from "./access";
import {
  AccountSetup,
  clientAddress,
  Contract,
  Current,
  Input,
  Public,
  sessionCookie,
  type AppRequest,
  ApiSession,
} from "./http";
import { AppConfig } from "./config";

/** Credential flows that set or clear the session cookie. */
@ApiTags("Konto")
@ApiSession()
@Controller("api/auth")
export class AuthController {
  constructor(
    @Inject(CREDENTIAL_COMMANDS)
    private readonly credentials: CredentialCommands,
    private readonly config: AppConfig,
  ) {}

  @Public()
  @Post("login")
  @Contract({
    body: credentials,
    response: ok,
    code: 201,
    summary: "Anmelden",
  })
  async login(
    @Input("body") data: z.infer<typeof credentials>,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session, maxAge } = await this.credentials.execute(
      {
        ip: clientAddress(req),
        previousToken: sessionCookie(req, this.config.sessionCookie),
      },
      { name: "accounts.sign-in.v1", credentials: data },
    );
    res.cookie(this.config.sessionCookie, session, {
      ...this.cookieOptions(),
      maxAge,
    });
    return { ok: true };
  }

  @Public()
  @Post("logout")
  @Contract({ response: ok, code: 201, summary: "Abmelden" })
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

  @Public()
  @Post("reset-request")
  @Contract({
    body: resetRequest,
    response: ok,
    code: 201,
    summary: "Passwortlink anfordern",
  })
  async resetRequest(
    @Input("body") body: z.infer<typeof resetRequest>,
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
    body: tokenPassword,
    response: ok,
    code: 201,
    summary: "Passwort zurücksetzen",
  })
  async reset(
    @Input("body") body: z.infer<typeof tokenPassword>,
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
    body: tokenPassword,
    response: ok,
    code: 201,
    summary: "Einladung annehmen",
  })
  async accept(
    @Input("body") body: z.infer<typeof tokenPassword>,
    @Req() req: AppRequest,
  ) {
    await this.credentials.execute(
      { ip: clientAddress(req) },
      { name: "accounts.accept-invitation.v1", input: body },
    );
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

/** The signed-in account: identity, password policy and second factor. */
@AccountSetup()
@ApiTags("Konto")
@ApiSession()
@Controller("api/auth")
export class AccountController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
    @Inject(PUBLIC_QUERY_REGISTRY)
    private readonly publicQueries: PublicQueryRegistry,
    @Inject(COMMAND_REGISTRY) private readonly commands: CommandRegistry,
  ) {}

  @Get("me")
  @Contract({
    response: actor,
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
    response: passwordPolicy,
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

  @Post("totp/setup")
  @Contract({
    body: totpSetupInput,
    response: totpSetup,
    code: 201,
    summary: "Zwei-Faktor-Einrichtung starten",
  })
  setup(
    @Current() actor: Actor,
    @Input("body") body: z.infer<typeof totpSetupInput>,
  ) {
    return this.commands.execute(actor, {
      name: "accounts.start-totp-enrollment.v1",
      input: body,
    });
  }

  @Post("totp/confirm")
  @Contract({
    body: totpCode,
    response: recoveryCodes,
    code: 201,
    summary: "Zweiten Faktor bestätigen",
  })
  confirm(
    @Current() actor: Actor,
    @Input("body") body: z.infer<typeof totpCode>,
  ) {
    return this.commands.execute(actor, {
      name: "accounts.confirm-totp-enrollment.v1",
      input: body,
    });
  }

  @Post("totp/disable")
  @Contract({
    body: totpDisable,
    response: ok,
    code: 201,
    summary: "Zweiten Faktor deaktivieren",
  })
  async disable(
    @Current() actor: Actor,
    @Input("body") body: z.infer<typeof totpDisable>,
  ) {
    await this.commands.execute(actor, {
      name: "accounts.disable-totp.v1",
      input: body,
    });
    return { ok: true };
  }
}
