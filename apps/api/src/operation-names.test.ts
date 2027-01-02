import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import * as access from "@gemeinde/contracts/access";
import * as accounts from "@gemeinde/contracts/accounts";
import * as administration from "@gemeinde/contracts/administration";
import * as agenda from "@gemeinde/contracts/agenda";
import * as announcements from "@gemeinde/contracts/announcements";
import * as disclosure from "@gemeinde/contracts/disclosure";
import * as documents from "@gemeinde/contracts/documents";
import * as eventData from "@gemeinde/contracts/event-data";
import * as events from "@gemeinde/contracts/events";
import * as groups from "@gemeinde/contracts/groups";
import * as guestRegistrations from "@gemeinde/contracts/guest-registrations";
import * as images from "@gemeinde/contracts/images";
import * as messaging from "@gemeinde/contracts/messaging";
import * as people from "@gemeinde/contracts/people";
import * as meetings from "@gemeinde/contracts/meetings";
import * as notifications from "@gemeinde/contracts/notifications";
import * as posts from "@gemeinde/contracts/posts";
import * as followUps from "@gemeinde/contracts/followups";
import * as newsletters from "@gemeinde/contracts/newsletters";
import * as routines from "@gemeinde/contracts/routines";
import * as wiki from "@gemeinde/contracts/wiki";
import * as registrations from "@gemeinde/contracts/registrations";
import * as eventPublication from "@gemeinde/contracts/event-publication";
import * as groupPublication from "@gemeinde/contracts/group-publication";
import * as publicPages from "@gemeinde/contracts/public-pages";
import * as embedding from "@gemeinde/contracts/embedding";
import * as screens from "@gemeinde/contracts/screens";
import * as reports from "@gemeinde/contracts/reports";
import * as resources from "@gemeinde/contracts/resources";
import * as servicePlanning from "@gemeinde/contracts/service-planning";
import * as songs from "@gemeinde/contracts/songs";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const contracts = [
  access,
  accounts,
  administration,
  agenda,
  announcements,
  disclosure,
  documents,
  eventData,
  events,
  groups,
  guestRegistrations,
  images,
  messaging,
  notifications,
  people,
  posts,
  wiki,
  followUps,
  routines,
  newsletters,
  registrations,
  meetings,
  eventPublication,
  groupPublication,
  publicPages,
  embedding,
  screens,
  reports,
  resources,
  servicePlanning,
  songs,
];

/** The versioned names that a contract schema accepts in its `name` field. */
function schemaNames(value: unknown, seen = new Set<unknown>()): string[] {
  if (!value || typeof value !== "object" || seen.has(value)) return [];
  seen.add(value);
  if (value instanceof z.ZodDiscriminatedUnion)
    return value.options.flatMap((option) => schemaNames(option, seen));
  if (value instanceof z.ZodObject) {
    const name: unknown = value.shape.name;
    if (name instanceof z.ZodLiteral)
      return [...name.values].filter((entry) => typeof entry === "string");
    if (name instanceof z.ZodEnum) return name.options.map(String);
    return [];
  }
  if (value instanceof z.ZodType) return [];
  return Object.values(value).flatMap((entry) => schemaNames(entry, seen));
}

const sourceRoot = __dirname;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")
      ? [path]
      : [];
  });
}

describe("versioned names", () => {
  it("uses only names known to a contract schema in apps/api/src", () => {
    const known = new Set([
      ...contracts.flatMap((module) => schemaNames(module)),
      ...Object.values(events.outboxEvents),
    ]);
    const unknown = sourceFiles(sourceRoot).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/["'`]([\w.-]+\.v\d+)["'`]/g)]
        .map(([, name]) => name ?? "")
        .filter((name) => !known.has(name))
        .map((name) => relative(sourceRoot, file) + ": " + name),
    );
    expect(unknown).toEqual([]);
  });
});
