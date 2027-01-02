import { health } from "@gemeinde/contracts/scalars";
import "reflect-metadata";
import { Controller, Get, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { Access } from "./access";
import { commandRegistryProvider } from "./commands";
import { accessProviders } from "./composition/access";
import { accountProviders } from "./composition/accounts";
import { administrationProviders } from "./composition/administration";
import { agendaProviders } from "./composition/agenda";
import { announcementProviders } from "./composition/announcements";
import { documentProviders } from "./composition/documents";
import { eventDataProviders } from "./composition/event-data";
import { eventProviders } from "./composition/events";
import { groupProviders } from "./composition/groups";
import { imageProviders } from "./composition/images";
import { messagingProviders } from "./composition/messaging";
import { notificationProviders } from "./composition/notifications";
import { peopleProviders } from "./composition/people";
import { meetingProviders } from "./composition/meetings";
import { postProviders } from "./composition/posts";
import { newsletterProviders } from "./composition/newsletters";
import { routineProviders } from "./composition/routines";
import { followUpProviders } from "./composition/followups";
import { wikiProviders } from "./composition/wiki";
import { registrationProviders } from "./composition/registrations";
import { reportProviders } from "./composition/reports";
import { resourceProviders } from "./composition/resources";
import { screenProviders } from "./composition/screens";
import { servicePlanningProviders } from "./composition/service-planning";
import { songProviders } from "./composition/songs";
import { AppConfig } from "./config";
import { credentialCommandsProvider } from "./credential-commands";
import { Database } from "./database";
import { Contract, Errors, HttpLogging, Public } from "./http";
import { Mail } from "./mail";
import { queryRegistryProviders } from "./queries";
import { Security, WriteAuthorization } from "./security";
import { apiControllers } from "./controllers";

@Controller()
class HealthController {
  @Public()
  @Get("health")
  @Contract({ response: health, summary: "API-Status" })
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
  controllers: [HealthController, ...apiControllers],
  providers: [
    Database,
    AppConfig,
    Mail,
    Access,
    ...accountProviders,
    ...accessProviders,
    ...administrationProviders,
    ...agendaProviders,
    ...announcementProviders,
    ...documentProviders,
    ...eventDataProviders,
    ...eventProviders,
    ...groupProviders,
    ...messagingProviders,
    ...notificationProviders,
    ...peopleProviders,
    ...registrationProviders,
    ...meetingProviders,
    ...postProviders,
    ...wikiProviders,
    ...followUpProviders,
    ...routineProviders,
    ...newsletterProviders,
    ...imageProviders,
    ...reportProviders,
    ...resourceProviders,
    ...screenProviders,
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
