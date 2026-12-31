import { id } from "@gemeinde/contracts/scalars";
import {
  CanActivate,
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import {
  assertWritable,
  requireAllowed,
  UseCaseError,
} from "@gemeinde/foundation";
import { Observable } from "rxjs";
import { Access, allows, assert, type Actor, type Effective } from "./access";
import { Auth } from "./auth";
import { AppConfig } from "./config";
import { Database } from "./database";
import {
  ACCOUNT_SETUP,
  type AppRequest,
  getContract,
  PUBLIC,
  REQUIREMENT,
  type Requirement,
  sessionCookie,
  validate,
} from "./http";

@Injectable()
export class Security implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(Auth) private readonly auth: Auth,
    private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AppRequest>();
    const contract = getContract(this.reflector, context);
    // Every route declares a contract; a route without one is never served.
    if (!contract) throw UseCaseError.forbidden();
    if (!isRead(req))
      verifyWriteRequest(
        req,
        contract.formFiles ?? contract.plainForm,
        this.config.env.APP_URL,
      );
    if (!this.reflector.get(PUBLIC, context.getHandler()))
      req.actor = await this.authenticate(
        req,
        !!this.reflector.getAllAndOverride<true | undefined>(ACCOUNT_SETUP, [
          context.getHandler(),
          context.getClass(),
        ]),
      );
    if (contract.formFiles && !req.is("multipart/form-data"))
      throw new UseCaseError(
        "unsupported_media_type",
        "Datei-Upload erforderlich.",
      );
    validate(contract, req);
    const requirement = this.reflector.get<Requirement | undefined>(
      REQUIREMENT,
      context.getHandler(),
    );
    if (requirement && req.actor) checkRequirement(req.actor, requirement);
    return true;
  }

  private async authenticate(req: AppRequest, setsUpAccount: boolean) {
    const actor = await this.auth.resolveSession(
      sessionCookie(req, this.config.sessionCookie),
      isBackground(req),
    );
    if (!actor) throw UseCaseError.unauthorized();
    if (actor.secondFactorMissing && !setsUpAccount)
      throw UseCaseError.forbidden(
        "Richte unter „Mein Konto“ zuerst den zweiten Faktor ein. Er ist für die Rechteverwaltung Pflicht.",
      );
    const simulation = req.get("x-simulate-person");
    return simulation ? this.simulate(req, actor, simulation) : actor;
  }

  private async simulate(req: AppRequest, actor: Actor, simulation: string) {
    const canSimulate = allows(actor.rights, "access.simulate");
    requireAllowed(canSimulate);
    // A simulated session may only read.
    if (!isRead(req)) assertWritable({ simulation: true });
    const input = id.safeParse(simulation);
    if (!input.success) throw UseCaseError.forbidden("Ungültige Simulation.");
    return this.auth.simulateAccount(actor, input.data, canSimulate);
  }
}

function checkRequirement(actor: Actor, { permission }: Requirement) {
  if (typeof permission === "string") assert(actor, permission);
  else
    requireAllowed(
      permission.some((candidate) => allows(actor.rights, candidate)),
    );
}

const isRead = (req: AppRequest) =>
  req.method === "GET" || req.method === "HEAD";

/** Requests that an open page repeats without anybody using it. */
const isBackground = (req: AppRequest) =>
  !!req.get("x-background") || req.get("accept") === "text/event-stream";

function verifyWriteRequest(req: AppRequest, form: unknown, appUrl: string) {
  const origin = req.get("origin");
  if (
    (origin && origin !== new URL(appUrl).origin) ||
    ["cross-site", "same-site"].includes(req.get("sec-fetch-site") ?? "")
  )
    throw UseCaseError.forbidden("Anfrage von einer fremden Website.");
  if (!form && req.body && !req.is("application/json"))
    throw UseCaseError.forbidden("JSON-Anfrage erforderlich.");
}

function effectiveRights(rights: Effective[]) {
  return [
    ...new Set(
      rights.map(({ permission, scope, level }) =>
        JSON.stringify([permission, scope.kind, scope.id, level]),
      ),
    ),
  ]
    .sort()
    .join("\n");
}

export function verifyWriteActor(auth: Auth, access: Access, actor: Actor) {
  const initial = effectiveRights(actor.rights);
  return async () => {
    if (!(await auth.isCurrentSession(actor)))
      throw UseCaseError.unauthorized();
    if (
      initial !==
      effectiveRights(await access.resolve(actor.personId, undefined, true))
    )
      throw UseCaseError.forbidden(
        "Deine Berechtigungen wurden geändert. Bitte wiederhole die Aktion.",
      );
  };
}

@Injectable()
export class WriteAuthorization implements NestInterceptor {
  constructor(
    private readonly db: Database,
    @Inject(Auth) private readonly auth: Auth,
    private readonly access: Access,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<AppRequest>();
    const actor = req.actor;
    if (!actor || isRead(req)) return next.handle();
    const verify = verifyWriteActor(this.auth, this.access, actor);
    return new Observable((subscriber) =>
      this.db.withWriteCheck(verify, () => next.handle().subscribe(subscriber)),
    );
  }
}
