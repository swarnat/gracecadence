import { canEditEvent } from "@gemeinde/backend/events";
import "reflect-metadata";
import { Controller, Get, Logger, Module } from "@nestjs/common";
import {
  NestFactory,
  APP_FILTER,
  APP_GUARD,
  APP_INTERCEPTOR,
} from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { dto } from "@gemeinde/shared";
import cookieParser from "cookie-parser";
import express, { type Response, type Request } from "express";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Contract, Public, Errors, HttpLogging } from "./http";
import { Access, allows, principal } from "./access";
import {
  createEventResourceBookings,
  createResources,
} from "./infrastructure/resources/resources";
import { ResourcesController } from "./resources.controller";
import { AvailabilityController } from "./availability.controller";
import { createAvailability } from "./infrastructure/service-planning/availability";
import { AUDIT_READS } from "./audit-reads";
import { createAuditReads } from "./infrastructure/audit/reads";
import { ACCESS_USE_CASES } from "./access-use-cases";
import { createAccessUseCases } from "./infrastructure/access/use-cases";
import { ADMINISTRATION_USE_CASES } from "./administration-use-cases";
import { createAdministrationUseCases } from "./infrastructure/administration/use-cases";
import { MESSAGING_USE_CASES } from "./messaging-use-cases";
import { createMessagingUseCases } from "./infrastructure/messaging/use-cases";
import { AdminController } from "./admin.controller";
import { APPOINTMENT_COMMANDS } from "./appointment-command";
import { Auth } from "./auth";
import {
  ACCOUNT_READS,
  CALENDAR_FEEDS,
  type AccountReads,
} from "./account-reads";
import { accountLinkMail } from "./mail-kinds";
import { registerScheduleMailChecks } from "./infrastructure/events/schedule-mail";
import { CalendarFeedsController } from "./calendar-feeds.controller";
import { createCalendarFeeds } from "./infrastructure/accounts/calendar-feeds";
import { createAccountReads } from "./infrastructure/accounts/account-reads";
import { createAuth } from "./infrastructure/accounts/use-cases";
import { AuthController } from "./auth.controller";
import {
  CREDENTIAL_COMMANDS,
  createCredentialCommands,
} from "./credential-commands";
import {
  QUERY_REGISTRY,
  PUBLIC_QUERY_REGISTRY,
  createQueries,
  createPublicQueries,
} from "./queries";
import { COMMAND_REGISTRY, createCommands } from "./commands";
import { AppConfig, COOKIE } from "./config";
import { Database } from "./database";
import { DOCUMENT_USE_CASES } from "./document-use-cases";
import { createDocumentUseCases } from "./infrastructure/documents/use-cases";
import { DocumentsController } from "./documents.controller";
import { EVENT_QUERIES } from "./event-query";
import { PLANNING_CATALOG_COMMANDS } from "./planning-catalog-command";
import {
  EVENT_COMMANDS,
  TEMPLATE_EFFECTS,
  TEMPLATE_USE_CASES,
} from "./event-command";
import type { EventTemplateEffects } from "@gemeinde/contracts/events";
import { createTemplateUseCases } from "./infrastructure/events/templates";
import { createTemplateDemand } from "./infrastructure/service-planning/template-demand";
import { createTemplateType } from "./infrastructure/event-data/template-type";
import { createAgendaChangeTasks } from "./infrastructure/agenda/change-tasks";
import { createAssignmentChangePreview } from "./infrastructure/service-planning/change-preview";
import {
  createSwapUseCases,
  registerSwapMailCheck,
} from "./infrastructure/service-planning/swaps";
import { registerServiceRequestMail } from "./infrastructure/service-planning/service-request-mail";
import { SwapController } from "./swap.controller";
import { EVENT_DATA_USE_CASES } from "./event-data-use-cases";
import { createEventDataUseCases } from "./infrastructure/event-data/use-cases";
import { EventDataController } from "./event-data.controller";
import {
  GROUP_MEMBERSHIP_TRANSFERS,
  GROUPS_USE_CASES,
} from "./groups-use-cases";
import { createGroupMembershipTransfers } from "./infrastructure/groups/membership-transfers";
import { createGroupsUseCases } from "./infrastructure/groups/use-cases";
import { GroupsController } from "./groups.controller";
import { Mail } from "./mail";
import { PEOPLE_COMMANDS } from "./people-command";
import { createPeopleCommands } from "./infrastructure/people/commands";
import { PEOPLE_QUERIES } from "./people-query";
import { createPeopleQueries } from "./infrastructure/people/queries";
import { PeopleController } from "./people.controller";
import { AgendaController } from "./agenda.controller";
import { AGENDA_COMMANDS, AGENDA_PERSON_REASSIGNMENT } from "./agenda-command";
import { AGENDA_QUERIES } from "./agenda-query";
import {
  createAgendaCommands,
  createAgendaPersonReassignment,
} from "./infrastructure/agenda/agenda-commands";
import { createAgendaQueries } from "./infrastructure/agenda/agenda-queries";
import { createAppointmentCommands } from "./infrastructure/events/appointment-commands";
import { createEventQueries } from "./infrastructure/events/event-queries";
import { createPlanningCatalogCommands } from "./infrastructure/events/planning-catalog-commands";
import { createEventCommands } from "./infrastructure/events/event-commands";
import { createSeriesWorker } from "./infrastructure/events/series";
import { PersonalServiceUpdates } from "./personal-service-updates";
import {
  AGENDA_SONG_LOOKUP,
  ARRANGEMENT_USE_CASES,
  SONG_USE_CASES,
} from "./song-use-cases";
import { createArrangementUseCases } from "./infrastructure/songs/arrangements";
import { createSongLookup } from "./infrastructure/songs/catalog";
import { createSongUseCases } from "./infrastructure/songs/use-cases";
import { SongsController } from "./songs.controller";
import {
  EVENT_ASSIGNMENT_RECONCILIATION,
  PERSON_ASSIGNMENT_CHANGES,
  SERVICE_PLANNING_COMMANDS,
  AVAILABILITY_USE_CASES,
  SWAP_USE_CASES,
  type SwapUseCases,
} from "./service-planning-command";
import { createEventAssignmentReconciliation } from "./infrastructure/service-planning/event-assignment-reconciliation";
import { createPersonAssignmentChanges } from "./infrastructure/service-planning/person-assignment-changes";
import { createServicePlanningCommands } from "./infrastructure/service-planning/commands";
import { SERVICE_PLANNING_QUERIES } from "./service-planning-query";
import { createServicePlanningQueries } from "./infrastructure/service-planning/queries";
import { createAssignmentWorker } from "./infrastructure/service-planning/assignment-workflow";
import { PlanningController } from "./planning.controller";
import { Security, WriteAuthorization, verifyWriteActor } from "./security";

const AGENDA_CHANGE_TASKS = Symbol("agenda change tasks");
const ASSIGNMENT_CHANGE_PREVIEW = Symbol("assignment change preview");
const EVENT_RESOURCE_BOOKINGS = Symbol("event resource bookings");
const RESOURCES = Symbol("resource use cases");
const ASSIGNMENT_WORKER = Symbol("assignment worker");
const SERIES_WORKER = Symbol("series worker");

@Controller()
class HealthController {
  @Public()
  @Get("health")
  @Contract({ response: dto.health, summary: "API-Status" })
  health() {
    return { status: "ok" };
  }
}

const MAIL_DELIVERY_CHECKS = Symbol("mail delivery checks");

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true })],
  controllers: [
    HealthController,
    AuthController,
    AdminController,
    GroupsController,
    PeopleController,
    PlanningController,
    DocumentsController,
    EventDataController,
    SongsController,
    AgendaController,
    ResourcesController,
    AvailabilityController,
    SwapController,
    CalendarFeedsController,
  ],
  providers: [
    Database,
    AppConfig,
    Mail,
    Access,
    {
      // Each module decides whether its queued mails are still current.
      provide: MAIL_DELIVERY_CHECKS,
      inject: [Database, Mail, ACCOUNT_READS],
      useFactory: (db: Database, mail: Mail, accounts: AccountReads) => {
        mail.registerDeliveryCheck(
          accountLinkMail,
          ({ tokenId }, { to }, now) =>
            accounts.mayDeliverLink(tokenId, to, now),
        );
        registerScheduleMailChecks(db, mail);
        registerSwapMailCheck(db, mail);
        registerServiceRequestMail(db, mail);
        return true;
      },
    },
    {
      provide: CALENDAR_FEEDS,
      inject: [Database, Access, AppConfig, Auth],
      useFactory: (
        db: Database,
        access: Access,
        config: AppConfig,
        auth: Auth,
      ) =>
        createCalendarFeeds(db, access, config, (actor) =>
          verifyWriteActor(auth, access, actor),
        ),
    },
    {
      provide: ARRANGEMENT_USE_CASES,
      inject: [Database, Auth, Access],
      useFactory: createArrangementUseCases,
    },
    {
      provide: AGENDA_CHANGE_TASKS,
      inject: [Database],
      useFactory: createAgendaChangeTasks,
    },
    {
      provide: ASSIGNMENT_CHANGE_PREVIEW,
      inject: [Database],
      useFactory: createAssignmentChangePreview,
    },
    {
      provide: AVAILABILITY_USE_CASES,
      inject: [Database, Auth, Access],
      useFactory: createAvailability,
    },
    {
      provide: SWAP_USE_CASES,
      inject: [Database, Auth, Access, AppConfig, Mail, PersonalServiceUpdates],
      useFactory: createSwapUseCases,
    },
    {
      provide: Symbol("swap expiration worker"),
      inject: [Mail, SWAP_USE_CASES],
      useFactory: (mail: Mail, swaps: SwapUseCases) => ({
        onApplicationBootstrap: () =>
          mail.swapExpirations(swaps.expire.bind(swaps)),
      }),
    },
    {
      provide: TEMPLATE_USE_CASES,
      inject: [Database, Auth, Access],
      useFactory: createTemplateUseCases,
    },
    {
      provide: TEMPLATE_EFFECTS,
      inject: [Database],
      useFactory: (db: Database): EventTemplateEffects => {
        const demand = createTemplateDemand(db);
        const type = createTemplateType(db);
        return {
          async initialize(eventId, template) {
            await type(eventId, template.eventTypeId);
            await demand(eventId, template.services);
          },
        };
      },
    },
    {
      provide: EVENT_RESOURCE_BOOKINGS,
      inject: [Database],
      useFactory: createEventResourceBookings,
    },
    {
      provide: RESOURCES,
      inject: [Database, Auth, Access, Mail],
      useFactory: (db: Database, auth: Auth, access: Access, mail: Mail) =>
        createResources(db, {
          verify: (actor) => verifyWriteActor(auth, access, actor),
          can: (actor, right, target) => allows(actor.rights, right, target),
          canEditEvent: (actor, target) =>
            canEditEvent(principal(actor), target),
          notify: (key, message) => mail.enqueue(key, message),
        }),
    },
    { provide: AUDIT_READS, inject: [Database], useFactory: createAuditReads },
    {
      provide: ACCOUNT_READS,
      inject: [Database],
      useFactory: createAccountReads,
    },
    {
      provide: Auth,
      inject: [Database, Access, AppConfig, Mail],
      useFactory: createAuth,
    },
    {
      provide: GROUPS_USE_CASES,
      inject: [Database, Auth, Access, AUDIT_READS],
      useFactory: createGroupsUseCases,
    },
    {
      provide: PEOPLE_QUERIES,
      inject: [Database, AUDIT_READS],
      useFactory: createPeopleQueries,
    },
    {
      provide: GROUP_MEMBERSHIP_TRANSFERS,
      inject: [Database],
      useFactory: createGroupMembershipTransfers,
    },
    {
      provide: PERSON_ASSIGNMENT_CHANGES,
      inject: [Database],
      useFactory: createPersonAssignmentChanges,
    },
    {
      provide: PEOPLE_COMMANDS,
      inject: [
        Database,
        Auth,
        Access,
        AGENDA_PERSON_REASSIGNMENT,
        GROUP_MEMBERSHIP_TRANSFERS,
        PERSON_ASSIGNMENT_CHANGES,
        ACCOUNT_READS,
      ],
      useFactory: createPeopleCommands,
    },
    {
      provide: MESSAGING_USE_CASES,
      inject: [Database, Auth, Access, PEOPLE_QUERIES, Mail],
      useFactory: createMessagingUseCases,
    },
    {
      provide: ADMINISTRATION_USE_CASES,
      inject: [Database, Auth, Access, AUDIT_READS],
      useFactory: createAdministrationUseCases,
    },
    {
      provide: ACCESS_USE_CASES,
      inject: [Database, Auth, Access],
      useFactory: createAccessUseCases,
    },
    {
      provide: SERVICE_PLANNING_QUERIES,
      inject: [Database],
      useFactory: createServicePlanningQueries,
    },
    {
      provide: ASSIGNMENT_WORKER,
      inject: [Database, Mail],
      useFactory: createAssignmentWorker,
    },
    {
      provide: SERIES_WORKER,
      inject: [Database, Mail, EVENT_RESOURCE_BOOKINGS, TEMPLATE_EFFECTS],
      useFactory: createSeriesWorker,
    },
    {
      provide: DOCUMENT_USE_CASES,
      inject: [Database, Auth, Access],
      useFactory: createDocumentUseCases,
    },
    {
      provide: EVENT_DATA_USE_CASES,
      inject: [Database, Auth, Access],
      useFactory: createEventDataUseCases,
    },
    PersonalServiceUpdates,
    {
      provide: SERVICE_PLANNING_COMMANDS,
      inject: [Database, Auth, Access, Mail, AppConfig, PersonalServiceUpdates],
      useFactory: createServicePlanningCommands,
    },
    {
      provide: APPOINTMENT_COMMANDS,
      inject: [Database, Auth, Access, EVENT_RESOURCE_BOOKINGS],
      useFactory: createAppointmentCommands,
    },
    {
      provide: EVENT_QUERIES,
      inject: [Database],
      useFactory: createEventQueries,
    },
    {
      provide: PLANNING_CATALOG_COMMANDS,
      inject: [Database, Auth, Access],
      useFactory: createPlanningCatalogCommands,
    },
    {
      provide: EVENT_ASSIGNMENT_RECONCILIATION,
      inject: [Database, Mail, AppConfig],
      useFactory: createEventAssignmentReconciliation,
    },
    {
      provide: EVENT_COMMANDS,
      inject: [
        Database,
        Auth,
        Access,
        Mail,
        AppConfig,
        PersonalServiceUpdates,
        EVENT_ASSIGNMENT_RECONCILIATION,
        EVENT_RESOURCE_BOOKINGS,
        TEMPLATE_EFFECTS,
        AGENDA_CHANGE_TASKS,
        ASSIGNMENT_CHANGE_PREVIEW,
      ],
      useFactory: createEventCommands,
    },
    {
      provide: AGENDA_SONG_LOOKUP,
      inject: [Database],
      useFactory: createSongLookup,
    },
    {
      provide: SONG_USE_CASES,
      inject: [Database, Auth, Access, AGENDA_SONG_LOOKUP],
      useFactory: createSongUseCases,
    },
    {
      provide: AGENDA_COMMANDS,
      inject: [Database, Auth, Access, AGENDA_SONG_LOOKUP],
      useFactory: createAgendaCommands,
    },
    {
      provide: AGENDA_QUERIES,
      inject: [Database, AGENDA_SONG_LOOKUP],
      useFactory: createAgendaQueries,
    },
    {
      provide: AGENDA_PERSON_REASSIGNMENT,
      inject: [Database],
      useFactory: createAgendaPersonReassignment,
    },
    {
      provide: CREDENTIAL_COMMANDS,
      inject: [Auth, SERVICE_PLANNING_COMMANDS, SWAP_USE_CASES],
      useFactory: createCredentialCommands,
    },
    {
      provide: COMMAND_REGISTRY,
      inject: [
        AGENDA_COMMANDS,
        EVENT_COMMANDS,
        APPOINTMENT_COMMANDS,
        PLANNING_CATALOG_COMMANDS,
        GROUPS_USE_CASES,
        EVENT_DATA_USE_CASES,
        SERVICE_PLANNING_COMMANDS,
        DOCUMENT_USE_CASES,
        SONG_USE_CASES,
        PEOPLE_COMMANDS,
        ACCESS_USE_CASES,
        MESSAGING_USE_CASES,
        ADMINISTRATION_USE_CASES,
        Auth,
        RESOURCES,
        TEMPLATE_USE_CASES,
        AVAILABILITY_USE_CASES,
        SWAP_USE_CASES,
        ARRANGEMENT_USE_CASES,
        CALENDAR_FEEDS,
      ],
      useFactory: createCommands,
    },
    {
      provide: QUERY_REGISTRY,
      inject: [
        AGENDA_QUERIES,
        EVENT_QUERIES,
        SERVICE_PLANNING_QUERIES,
        EVENT_DATA_USE_CASES,
        GROUPS_USE_CASES,
        PEOPLE_QUERIES,
        PEOPLE_COMMANDS,
        DOCUMENT_USE_CASES,
        SONG_USE_CASES,
        ADMINISTRATION_USE_CASES,
        ACCESS_USE_CASES,
        MESSAGING_USE_CASES,
        Auth,
        PersonalServiceUpdates,
        RESOURCES,
        TEMPLATE_USE_CASES,
        AVAILABILITY_USE_CASES,
        EVENT_COMMANDS,
        SWAP_USE_CASES,
        ARRANGEMENT_USE_CASES,
        CALENDAR_FEEDS,
      ],
      useFactory: createQueries,
    },
    {
      provide: PUBLIC_QUERY_REGISTRY,
      inject: [
        Auth,
        DOCUMENT_USE_CASES,
        SERVICE_PLANNING_QUERIES,
        SWAP_USE_CASES,
        CALENDAR_FEEDS,
      ],
      useFactory: createPublicQueries,
    },
    { provide: APP_GUARD, useClass: Security },
    { provide: APP_INTERCEPTOR, useClass: WriteAuthorization },
    { provide: APP_FILTER, useClass: Errors },
    { provide: APP_INTERCEPTOR, useClass: HttpLogging },
  ],
})
class AppModule {}

export async function createApp(logger = true) {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest's documented factory accepts a plain options object.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: logger ? ["log", "warn", "error"] : false,
    bodyParser: false,
  });
  const server = app.getHttpAdapter().getInstance();
  server.disable("x-powered-by");
  app.use((_req: Request, res: Response, next: () => void) => {
    res.setHeader(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "base-uri 'none'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
        "img-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
      ].join("; "),
    );
    next();
  });
  app.use((req: Request, res: Response, next: () => void) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    const path = req.path.toLowerCase();
    if (
      /^\/api(?:\/|$)/.test(path) ||
      path === "/health" ||
      path === "/health/"
    )
      res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  return app;
}

export function describeApi(
  app: Awaited<ReturnType<typeof createApp>>,
  cookieName = COOKIE,
) {
  const options = new DocumentBuilder()
    .setTitle("Gemeindeplanung")
    .setDescription(
      "Personen, Gruppen, Kalender, Dienste, Lieder und Dokumente",
    )
    .setVersion("0.2.0")
    .addCookieAuth(cookieName, { type: "apiKey" }, COOKIE)
    .build();
  const document = SwaggerModule.createDocument(app, options);
  document.openapi = "3.1.0";
  return document;
}

export async function start() {
  const app = await createApp();
  const config = app.get(AppConfig);
  const cfg = config.env;
  const server = app.getHttpAdapter().getInstance();
  if (cfg.TRUST_PROXY.length) server.set("trust proxy", cfg.TRUST_PROXY);
  if (
    config.secureCookies &&
    !cfg.TRUST_PROXY.length &&
    !["127.0.0.1", "::1"].includes(cfg.API_HOST)
  )
    new Logger("Bootstrap").warn(
      "Bei einem Reverse-Proxy muss TRUST_PROXY dessen IP-Adressen oder Netze enthalten.",
    );
  if (config.secureCookies) {
    app.use((_req: Request, res: Response, next: () => void) => {
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
      next();
    });
  }
  const web = resolve(__dirname, "../../web/dist");
  if (
    cfg.ENABLE_API_DOCS === "true" ||
    (cfg.ENABLE_API_DOCS === undefined &&
      !config.secureCookies &&
      process.env.NODE_ENV !== "production")
  )
    SwaggerModule.setup(
      "api/docs",
      app,
      describeApi(app, config.sessionCookie),
    );
  if (existsSync(web)) {
    app.use(express.static(web, { index: false }));
    server.get(
      /^(?!\/(?:api(?:\/|$)|health(?:\/|$)|assets(?:\/|$))).*$/i,
      (req: Request, res: Response, next: () => void) => {
        if (!req.accepts("html") || /\.[a-z0-9]+$/i.test(req.path)) {
          next();
          return;
        }
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(resolve(web, "index.html"));
      },
    );
  }
  // Keep /health and /api on the same origin for cookie authentication.
  app.enableShutdownHooks();
  await app.listen(cfg.API_PORT, cfg.API_HOST);
  return app;
}
