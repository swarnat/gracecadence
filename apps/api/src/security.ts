import {
  CanActivate,
  CallHandler,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NestInterceptor,
  UnauthorizedException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { dto, type Permission, type Target } from "@gemeinde/shared";
import { Observable } from "rxjs";
import { Access, allows, assert, type Actor, type Effective } from "./access";
import { Auth } from "./auth";
import { AppConfig } from "./config";
import { Database } from "./database";
import {
  type AppRequest,
  getContract,
  PUBLIC,
  REQUIREMENT,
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
    if (!contract) throw new ForbiddenException();
    const reading = isRead(req);
    if (!reading)
      verifyWriteRequest(req, contract.formFiles, this.config.env.APP_URL);
    if (!this.reflector.get(PUBLIC, context.getHandler())) {
      const actor = await this.auth.resolveSession(
        { name: "accounts.resolve-session.v1" },
        sessionCookie(req, this.config.sessionCookie),
      );
      if (!actor) throw new UnauthorizedException("Bitte melde dich an.");
      const simulation = req.get("x-simulate-person");
      if (simulation) {
        const canSimulate = allows(actor.rights, "access.simulate");
        if (!canSimulate)
          throw new ForbiddenException(
            "Für diese Aktion fehlt die Berechtigung.",
          );
        if (!reading)
          throw new ForbiddenException(
            "Die Rechte-Simulation ist schreibgeschützt.",
          );
        const input = dto.id.safeParse(simulation);
        if (!input.success)
          throw new ForbiddenException("Ungültige Simulation.");
        req.actor = await this.auth.simulateAccount(
          { name: "accounts.simulate-account.v1", personId: input.data },
          actor,
          canSimulate,
        );
      } else {
        req.actor = actor;
      }
    }
    const requirement = this.reflector.get<
      | {
          permission: Permission | readonly Permission[];
          scopeResolver: (request: AppRequest) => Target;
        }
      | undefined
    >(REQUIREMENT, context.getHandler());
    if (contract.formFiles && !req.is("multipart/form-data"))
      throw new UnsupportedMediaTypeException("Datei-Upload erforderlich.");
    validate(contract, req);
    const actor = req.actor;
    if (requirement && actor) {
      const target = requirement.scopeResolver(req);
      const required = requirement.permission;
      if (typeof required === "string") assert(actor, required, target);
      else if (
        !required.some((permission) => allows(actor.rights, permission, target))
      )
        throw new ForbiddenException(
          "Für diese Aktion fehlt die Berechtigung.",
        );
    }
    return true;
  }
}

const isRead = (req: AppRequest) =>
  req.method === "GET" || req.method === "HEAD";

function verifyWriteRequest(
  req: AppRequest,
  formFiles: unknown,
  appUrl: string,
) {
  const origin = req.get("origin");
  if (
    (origin && origin !== new URL(appUrl).origin) ||
    ["cross-site", "same-site"].includes(req.get("sec-fetch-site") ?? "")
  )
    throw new ForbiddenException("Anfrage von einer fremden Website.");
  if (!formFiles && req.body && !req.is("application/json"))
    throw new ForbiddenException("JSON-Anfrage erforderlich.");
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
    if (
      !(await auth.isCurrentSession(
        { name: "accounts.check-session.v1" },
        actor,
      ))
    )
      throw new UnauthorizedException("Bitte melde dich an.");
    if (
      initial !==
      effectiveRights(await access.resolve(actor.personId, undefined, true))
    )
      throw new ForbiddenException(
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
