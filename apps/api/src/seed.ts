import { defaultBundles } from "./default-bundles";
import { password } from "@gemeinde/contracts/accounts";
import { defaultFactKinds } from "@gemeinde/contracts/event-data";
import { defaultOfferType } from "@gemeinde/contracts/registrations";
import { hash } from "argon2";
import { readSeedEnvironment } from "./config";
import { Database } from "./database";
import { dateObject, dayOf } from "./primitives";

type Transaction = Database["client"];
type SeedEnvironment = ReturnType<typeof readSeedEnvironment>;

const userGroupType = "Benutzergruppe";
const groupTypes = [
  { name: userGroupType, purpose: "USER", roles: ["Mitglied"] },
  { name: "Team", purpose: "TEAM", roles: ["Leitung", "Mitglied"] },
  defaultOfferType,
] as const;
const administratorPermissions = ["access.manage", "access.simulate"];

async function seedBundles(tx: Transaction) {
  for (const [name, entries] of Object.entries(defaultBundles)) {
    const json = entries.map((entry) => ({
      permission: entry.permission,
      ...(entry.level ? { level: entry.level } : {}),
    }));
    const bundle = await tx.bundle.upsert({
      where: { name },
      update: {},
      create: { name, entries: json },
    });
    if (!(await tx.bundleRevision.count({ where: { bundleId: bundle.id } })))
      await tx.bundleRevision.create({
        data: { bundleId: bundle.id, name, entries: bundle.entries ?? [] },
      });
  }
}

async function seedGroupTypes(tx: Transaction) {
  for (const { name, purpose, roles } of groupTypes) {
    const type = await tx.groupType.upsert({
      where: { name },
      update: {},
      create: { name, purpose },
    });
    for (const role of roles)
      await tx.groupRole.upsert({
        where: { typeId_name: { typeId: type.id, name: role } },
        update: {},
        create: { name: role, typeId: type.id },
      });
  }
}

/** Only at first, so that renamed kinds do not come back. */
async function seedFactKinds(tx: Transaction) {
  if (await tx.factKind.count()) return;
  for (const data of defaultFactKinds) await tx.factKind.create({ data });
}

async function administrationGroup(tx: Transaction, personId: string) {
  const type = await tx.groupType.findUniqueOrThrow({
    where: { name: userGroupType },
    include: { roles: true },
  });
  const [role] = type.roles;
  if (!role) throw new Error("Die Benutzergruppe hat keine Rolle.");
  const group = await tx.group.create({
    data: { name: "Administration", typeId: type.id, state: "ACTIVE" },
  });
  await tx.groupStateChange.create({
    data: { groupId: group.id, state: "ACTIVE", from: new Date() },
  });
  await tx.membership.create({
    data: {
      groupId: group.id,
      personId,
      roleId: role.id,
      state: "ACTIVE",
      validFrom: dateObject(dayOf()),
    },
  });
  return group.id;
}

async function grantAdministration(tx: Transaction, groupId: string) {
  const bundle = await tx.bundle.findUniqueOrThrow({ where: { name: "Büro" } });
  await tx.grant.create({
    data: { recipientId: groupId, bundleId: bundle.id, scope: "GLOBAL" },
  });
  for (const permission of administratorPermissions)
    await tx.grant.create({
      data: { recipientId: groupId, permission, scope: "GLOBAL" },
    });
}

async function seedAdministrator(tx: Transaction, env: SeedEnvironment) {
  const email = env.ADMIN_EMAIL;
  // After an update the seed only adds missing defaults. The first account may
  // have another address by now, so any account counts as set up.
  if (await tx.userAccount.count()) {
    process.stdout.write(
      "Es gibt bereits Konten. Fehlende Startdaten sind ergänzt, ein Konto wurde nicht angelegt.\n",
    );
    return;
  }
  const adminPassword = password
    .min(env.PASSWORD_MIN_LENGTH)
    .parse(env.ADMIN_PASSWORD);
  const person = await tx.person.create({
    data: { firstName: "Gemeinde", lastName: "Büro", email },
  });
  await tx.userAccount.create({
    data: {
      personId: person.id,
      email,
      passwordHash: await hash(adminPassword),
    },
  });
  await grantAdministration(tx, await administrationGroup(tx, person.id));
}

async function seed() {
  const env = readSeedEnvironment();
  const db = new Database();
  try {
    await db.writeOwned("seed", null, async (tx) => {
      await tx.settings.upsert({
        where: { id: "parish" },
        update: {},
        create: { name: "Gemeinde" },
      });
      await seedBundles(tx);
      await seedGroupTypes(tx);
      await seedFactKinds(tx);
      await seedAdministrator(tx, env);
    });
  } finally {
    await db.onApplicationShutdown();
  }
}
void seed();
