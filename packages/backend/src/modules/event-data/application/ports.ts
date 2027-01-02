import type {
  EventType,
  EventTypeDetails,
} from "@gemeinde/contracts/event-data";
import type { FactUnit } from "@gemeinde/contracts/event-data";
import type { FormValues } from "@gemeinde/foundation";

export type CustomData = {
  id: string;
  typeId: string | null;
  type: EventTypeDetails | null;
  values: FormValues;
  /** Whether the values were saved since the type was assigned. */
  filled: boolean;
  revision: number;
  entryCount: number;
};
export type DataContext = { data: CustomData | null; canEdit: boolean };
export type Entry = {
  id: string;
  title: string;
  values: FormValues;
  revision: number;
  createdAt: Date;
  archivedAt: Date | null;
};

export interface DataRepository {
  loadContext(eventId: string): Promise<DataContext | null>;
  listTypeOptions(): Promise<{ id: string; name: string }[]>;
}
export interface TypeTransaction {
  countAgendaTeams(ids: string[]): Promise<number>;
  /** The units of the kinds that take new fields. */
  activeFactUnits(ids: string[]): Promise<Map<string, FactUnit>>;
  /** What events of the type have stored. */
  listValues(
    typeId: string,
  ): Promise<{ title: string; startsAt: Date; values: FormValues }[]>;
  loadType(id: string): Promise<EventType | null>;
  createType(data: Omit<EventType, "id" | "revision">): Promise<EventType>;
  updateType(
    id: string,
    data: Omit<EventType, "id" | "revision">,
  ): Promise<EventType>;
}
export interface DataTransaction extends DataRepository {
  typeExists(id: string): Promise<boolean>;
  assignType(eventId: string, typeId: string | null): Promise<void>;
  saveValues(dataId: string, values: FormValues): Promise<void>;
}
export interface EntryTransaction {
  loadContext(eventId: string): Promise<DataContext | null>;
  loadEntry(
    dataId: string,
    entryId: string,
    includeArchived: boolean,
  ): Promise<Entry | null>;
  createEntry(
    dataId: string,
    data: Pick<Entry, "title" | "values">,
  ): Promise<Entry>;
  updateEntry(
    entryId: string,
    data: Pick<Entry, "title" | "values">,
  ): Promise<Entry>;
  setArchivedAt(entryId: string, at: Date | null): Promise<Entry>;
}
export type TransactionPort<Tx> = {
  inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
};
