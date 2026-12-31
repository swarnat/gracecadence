import { openTasks } from "@gemeinde/contracts/administration";
import { groupOpenRequests } from "@gemeinde/contracts/resources";
import { awaitsAnswer } from "@gemeinde/contracts/service-planning-views";
import { Controller, Get, Inject } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { features } from "./config";
import { ApiSession, Contract, Current } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

@ApiTags("Offene Aufgaben")
@ApiSession()
@Controller("api/tasks")
export class TasksController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  /** Counts the entries of the pages themselves, so that both always agree. */
  @Get()
  @Contract({
    response: openTasks,
    summary: "Zahl der Anfragen, die auf eine Antwort warten",
  })
  async open(@Current() actor: Actor) {
    const [services, swaps, requests, followUps, notifications] =
      await Promise.all([
        this.queries.execute(actor, {
          name: "service-assignments.list-mine.v1",
        }),
        this.queries.execute(actor, { name: "service.swap.list-mine.v1" }),
        features.modules.resources
          ? this.queries.execute(actor, {
              name: "resources.list-open-requests.v1",
              filter: {},
            })
          : [],
        this.queries.execute(actor, { name: "followups.count-due.v1" }),
        this.queries.execute(actor, { name: "notifications.count-unread.v1" }),
      ]);
    return {
      services:
        services.filter(awaitsAnswer).length +
        swaps.filter(({ canRespond }) => canRespond).length,
      bookings: groupOpenRequests(requests).length,
      followUps,
      notifications,
    };
  }
}
