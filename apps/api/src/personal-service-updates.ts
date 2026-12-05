import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { filter, map, Subject } from "rxjs";

@Injectable()
export class PersonalServiceUpdates implements OnModuleDestroy {
  private readonly changes = new Subject<ReadonlySet<string>>();

  forPerson(personId: string) {
    return this.changes.pipe(
      filter((people) => people.has(personId)),
      map(() => ({ data: { changed: true } })),
    );
  }

  publish(people: ReadonlySet<string>) {
    if (people.size) this.changes.next(people);
  }

  onModuleDestroy() {
    this.changes.complete();
  }
}
