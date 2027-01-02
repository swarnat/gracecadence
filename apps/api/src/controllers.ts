import { ExtensionsController } from "./extensions.controller";
import { available } from "./config";
import { AccountController, AuthController } from "./auth.controller";
import { AdminController } from "./admin.controller";
import { AgendaController } from "./agenda.controller";
import { AnnouncementsController } from "./announcements.controller";
import { AvailabilityController } from "./availability.controller";
import { CalendarController } from "./calendar.controller";
import { CalendarFeedsController } from "./calendar-feeds.controller";
import { DocumentsController } from "./documents.controller";
import { EventDataController } from "./event-data.controller";
import { EventGroupsController } from "./event-groups.controller";
import { GroupsController } from "./groups.controller";
import { ImagesController } from "./images.controller";
import { MeetingsController } from "./meetings.controller";
import { NotificationsController } from "./notifications.controller";
import { OffersController } from "./offers.controller";
import { RegistrationsController } from "./registrations.controller";
import { PublicOffersController } from "./public-offers.controller";
import { GuestRegistrationsController } from "./guest-registrations.controller";
import { PostsController } from "./posts.controller";
import { NewsletterIssuesController } from "./newsletter-issues.controller";
import { NewslettersController } from "./newsletters.controller";
import { PublicNewslettersController } from "./public-newsletters.controller";
import { FactKindsController } from "./fact-kinds.controller";
import { EventPublicationController } from "./event-publication.controller";
import {
  GroupPublicationController,
  PublicGroupsController,
} from "./group-publication.controller";
import { EmbeddingController } from "./embedding.controller";
import {
  PublicScreensController,
  ScreensController,
} from "./screens.controller";
import { PublicPagesController } from "./public-pages.controller";
import { ReportsController } from "./reports.controller";
import { RoutinesController } from "./routines.controller";
import { ContactController, FollowUpsController } from "./followups.controller";
import { WikiController } from "./wiki.controller";
import { PeopleController } from "./people.controller";
import { MessagesController } from "./messages.controller";
import { ResourcesController } from "./resources.controller";
import { ServicePlanController } from "./service-plan.controller";
import { SongsController } from "./songs.controller";
import { SwapController } from "./swap.controller";
import { TasksController } from "./tasks.controller";

/** REST controllers of the API, in the order of the former registration. */
export const apiControllers = [
  AuthController,
  AccountController,
  AdminController,
  MessagesController,
  ExtensionsController,
  GroupsController,
  MeetingsController,
  PostsController,
  WikiController,
  FollowUpsController,
  ContactController,
  RoutinesController,
  FactKindsController,
  EventPublicationController,
  GroupPublicationController,
  PublicGroupsController,
  PublicPagesController,
  EmbeddingController,
  ScreensController,
  PublicScreensController,
  ReportsController,
  NewslettersController,
  NewsletterIssuesController,
  PublicNewslettersController,
  ImagesController,
  OffersController,
  PublicOffersController,
  GuestRegistrationsController,
  RegistrationsController,
  PeopleController,
  EventGroupsController,
  CalendarController,
  ServicePlanController,
  ...available("documents", [DocumentsController]),
  ...available("announcements", [AnnouncementsController]),
  EventDataController,
  ...available("songs", [SongsController]),
  ...available("agenda", [AgendaController]),
  ...available("resources", [ResourcesController]),
  AvailabilityController,
  SwapController,
  CalendarFeedsController,
  TasksController,
  NotificationsController,
];
