import {
  meetingsArchiveCommand,
  meetingsCreateCommand,
  meetingsListCalendarQuery,
  meetingsListGroupsQuery,
  meetingsListQuery,
  meetingsUpdateCommand,
} from "@gemeinde/contracts/meetings";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createMeetingUseCases,
  type MeetingUseCases,
} from "../infrastructure/meetings/meetings";
import { Mail } from "../mail";
import { recordProvider } from "./record-provider";

const MEETING_USE_CASES = Symbol("meeting use cases");
export const MEETING_OPERATIONS = Symbol("meeting operations");

function meetingOperations({ meetings }: { meetings: MeetingUseCases }) {
  return {
    commands: [
      operation(meetingsCreateCommand, meetings.create),
      operation(meetingsUpdateCommand, meetings.update),
      operation(meetingsArchiveCommand, meetings.archive),
    ],
    queries: [
      operation(meetingsListQuery, meetings.list),
      operation(meetingsListGroupsQuery, meetings.listGroups),
      operation(meetingsListCalendarQuery, meetings.listCalendar),
    ],
  };
}
export type MeetingOperations = ReturnType<typeof meetingOperations>;

export const meetingProviders: Provider[] = [
  {
    provide: MEETING_USE_CASES,
    inject: [Database, Auth, Access, Mail],
    useFactory: createMeetingUseCases,
  },
  recordProvider(
    MEETING_OPERATIONS,
    { meetings: MEETING_USE_CASES },
    meetingOperations,
  ),
];
