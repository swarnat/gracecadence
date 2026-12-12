import "reflect-metadata";
import { Controller, Get, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { dto } from "@gemeinde/shared";
import { Access } from "./access";
import { commandRegistryProvider } from "./commands";
import { accessProviders } from "./composition/access";
import { accountProviders } from "./composition/accounts";
import { administrationProviders } from "./composition/administration";
import { agendaProviders } from "./composition/agenda";
import { documentProviders } from "./composition/documents";
import { eventDataProviders } from "./composition/event-data";
import { eventProviders } from "./composition/events";
import { groupProviders } from "./composition/groups";
import { messagingProviders } from "./composition/messaging";
import { peopleProviders } from "./composition/people";
import { resourceProviders } from "./composition/resources";
import { servicePlanningProviders } from "./composition/service-planning";
import { songProviders } from "./composition/songs";
import { AppConfig } from "./config";
import { credentialCommandsProvider } from "./credential-commands";
import { Database } from "./database";
import { Contract, Errors, HttpLogging, Public } from "./http";
import { Mail } from "./mail";
import { queryRegistryProviders } from "./queries";
import { Security, WriteAuthorization } from "./security";
import { ResourcesController } from "./resources.controller";
import { AvailabilityController } from "./availability.controller";
import { AdminController } from "./admin.controller";
import { CalendarFeedsController } from "./calendar-feeds.controller";
import { AuthController } from "./auth.controller";
import { DocumentsController } from "./documents.controller";
import { SwapController } from "./swap.controller";
import { EventDataController } from "./event-data.controller";
import { GroupsController } from "./groups.controller";
import { PeopleController } from "./people.controller";
import { AgendaController } from "./agenda.controller";
import { SongsController } from "./songs.controller";
import { PlanningController } from "./planning.controller";

@Controller()
class HealthController {
  @Public()
  @Get("health")
  @Contract({ response: dto.health, summary: "API-Status" })
  health() {
    return { status: "ok" };
  }
}

/**
 * The composition root. Each module contributes its adapters and registry
 * entries in `composition/<module>.ts`; the registries collect the entries.
 */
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
    ...accountProviders,
    ...accessProviders,
    ...administrationProviders,
    ...agendaProviders,
    ...documentProviders,
    ...eventDataProviders,
    ...eventProviders,
    ...groupProviders,
    ...messagingProviders,
    ...peopleProviders,
    ...resourceProviders,
    ...servicePlanningProviders,
    ...songProviders,
    commandRegistryProvider,
    credentialCommandsProvider,
    ...queryRegistryProviders,
    { provide: APP_GUARD, useClass: Security },
    { provide: APP_INTERCEPTOR, useClass: WriteAuthorization },
    { provide: APP_FILTER, useClass: Errors },
    { provide: APP_INTERCEPTOR, useClass: HttpLogging },
  ],
})
export class AppModule {}
