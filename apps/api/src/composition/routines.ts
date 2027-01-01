import { fillTemplate, missingFields } from "@gemeinde/backend/messaging";
import {
  routinesArchiveCommand,
  routinesCreateCommand,
  routinesGetOptionsQuery,
  routinesListPreviewPeopleQuery,
  routinesListQuery,
  routinesListRunsQuery,
  routinesPreviewQuery,
  routinesUpdateCommand,
} from "@gemeinde/contracts/routines";
import type { Provider } from "@nestjs/common";
import { Access, groupWhere, personWhere, principal } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  ROUTINE_FOLLOW_UPS,
  type RoutineFollowUps,
} from "../followups-use-cases";
import {
  createRoutineDisclosure,
  createRoutineErasure,
  createRoutineTransfers,
} from "../infrastructure/routines/person-data";
import type { RoutinePorts } from "../infrastructure/routines/ports";
import {
  createRoutineUseCases,
  type RoutineUseCases,
} from "../infrastructure/routines/routines";
import {
  createRoutineEvents,
  createRoutineRunner,
  createRoutineSweep,
} from "../infrastructure/routines/runs";
import { Mail } from "../mail";
import { activeMemberships, dateLabel, dateObject, dayOf } from "../primitives";
import { ROUTINE_EVENTS, ROUTINE_TRANSFERS } from "../routines-use-cases";
import { verifyWriteActor } from "../security";
import { recordProvider } from "./record-provider";
import { PERSON_DISCLOSURE, PERSON_ERASURE } from "./tokens";

const ROUTINE_PORTS = Symbol("routine ports");
const ROUTINE_USE_CASES = Symbol("routine use cases");
export const ROUTINE_OPERATIONS = Symbol("routine operations");

function routineOperations({ routines }: { routines: RoutineUseCases }) {
  return {
    commands: [
      operation(routinesCreateCommand, routines.create),
      operation(routinesUpdateCommand, routines.update),
      operation(routinesArchiveCommand, routines.archive),
    ],
    queries: [
      operation(routinesListQuery, routines.list),
      operation(routinesGetOptionsQuery, routines.options),
      operation(routinesListRunsQuery, routines.listRuns),
      operation(routinesListPreviewPeopleQuery, routines.previewPeople),
      operation(routinesPreviewQuery, routines.preview),
    ],
  };
}
export type RoutineOperations = ReturnType<typeof routineOperations>;

const render: RoutinePorts["render"] = ({ subject, text }, fields) => ({
  subject: fillTemplate(subject, fields),
  text: fillTemplate(text, fields),
  missing: missingFields([subject, text], fields),
});

export const routineProviders: Provider[] = [
  {
    provide: PERSON_DISCLOSURE.routines,
    inject: [Database],
    useFactory: createRoutineDisclosure,
  },
  {
    provide: PERSON_ERASURE.routines,
    inject: [Database],
    useFactory: createRoutineErasure,
  },
  {
    provide: ROUTINE_TRANSFERS,
    inject: [Database],
    useFactory: createRoutineTransfers,
  },
  {
    provide: ROUTINE_PORTS,
    inject: [Auth, Access, Mail, ROUTINE_FOLLOW_UPS],
    useFactory: (
      auth: Auth,
      access: Access,
      mail: Mail,
      createFollowUp: RoutineFollowUps,
    ): RoutinePorts => ({
      verify: (actor) => verifyWriteActor(auth, access, actor),
      principal,
      peopleWith: personWhere,
      groupsWith: groupWhere,
      activeMemberships: () => activeMemberships(),
      render,
      createFollowUp: (input) =>
        createFollowUp({ name: "followups.create-for-routine.v1", input }),
      sendMail: (runId, message) => mail.enqueue("routine:" + runId, message),
      queueRun: (runId) => mail.queueRoutineRun(runId),
      days: { today: () => dayOf(), read: dateLabel, write: dateObject },
    }),
  },
  {
    provide: ROUTINE_EVENTS,
    inject: [Database, ROUTINE_PORTS],
    useFactory: createRoutineEvents,
  },
  {
    provide: Symbol("routine jobs"),
    inject: [Database, ROUTINE_PORTS, Mail],
    useFactory: (db: Database, ports: RoutinePorts, mail: Mail) => ({
      onApplicationBootstrap: () =>
        mail.routineRuns(
          createRoutineRunner(db, ports),
          createRoutineSweep(db, ports),
        ),
    }),
  },
  {
    provide: ROUTINE_USE_CASES,
    inject: [Database, ROUTINE_PORTS],
    useFactory: createRoutineUseCases,
  },
  recordProvider(
    ROUTINE_OPERATIONS,
    { routines: ROUTINE_USE_CASES },
    routineOperations,
  ),
];
