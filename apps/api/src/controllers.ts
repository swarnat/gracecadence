import { AccountController, AuthController } from "./auth.controller";
import { AdminController } from "./admin.controller";
import { AgendaController } from "./agenda.controller";
import { AvailabilityController } from "./availability.controller";
import { CalendarController } from "./calendar.controller";
import { CalendarFeedsController } from "./calendar-feeds.controller";
import { DocumentsController } from "./documents.controller";
import { EventDataController } from "./event-data.controller";
import { EventGroupsController } from "./event-groups.controller";
import { GroupsController } from "./groups.controller";
import { PeopleController } from "./people.controller";
import { ResourcesController } from "./resources.controller";
import { ServicePlanController } from "./service-plan.controller";
import { SongsController } from "./songs.controller";
import { SwapController } from "./swap.controller";

/** REST controllers of the API, in the order of the former registration. */
export const apiControllers = [
  AuthController,
  AccountController,
  AdminController,
  GroupsController,
  PeopleController,
  EventGroupsController,
  CalendarController,
  ServicePlanController,
  DocumentsController,
  EventDataController,
  SongsController,
  AgendaController,
  ResourcesController,
  AvailabilityController,
  SwapController,
  CalendarFeedsController,
];
