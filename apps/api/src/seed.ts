import { hash } from "argon2";
import { defaultBundles, dto } from "@gemeinde/shared";
import { passwordMinimumSetting } from "./config";
import { Database } from "./database";
import { dateObject, dayOf } from "./primitives";

async function seed() {
  const db = new Database();
  try {
    await db.writeOwned("seed", null, async (tx) => {
      await tx.settings.upsert({
        where: { id: "parish" },
        update: {},
        create: { name: "Gemeinde" },
      });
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
        if (
          !(await tx.bundleRevision.count({ where: { bundleId: bundle.id } }))
        ) {
          await tx.bundleRevision.create({
            data: { bundleId: bundle.id, name, entries: bundle.entries ?? [] },
          });
        }
      }
      const types = [
        { name: "Benutzergruppe", purpose: "USER", roles: ["Mitglied"] },
        { name: "Team", purpose: "TEAM", roles: ["Leitung", "Mitglied"] },
      ] as const;
      for (const { name, purpose, roles } of types) {
        const type = await tx.groupType.upsert({
          where: { name },
          update: {},
          create: { name, purpose },
        });
        for (const name of roles)
          await tx.groupRole.upsert({
            where: { typeId_name: { typeId: type.id, name } },
            update: {},
            create: { name, typeId: type.id },
          });
      }
      const email = dto.email.parse(process.env.ADMIN_EMAIL);
      if (await tx.userAccount.findUnique({ where: { email } })) return;
      if (await tx.userAccount.count())
        throw new Error("Ein Administrationskonto wurde bereits eingerichtet.");
      const minimum = passwordMinimumSetting.parse(
        process.env.PASSWORD_MIN_LENGTH,
      );
      const password = dto.password
        .min(minimum)
        .parse(process.env.ADMIN_PASSWORD);
      const person = await tx.person.create({
        data: { firstName: "Gemeinde", lastName: "Büro", email },
      });
      await tx.userAccount.create({
        data: {
          personId: person.id,
          email,
          passwordHash: await hash(password),
        },
      });
      const type = await tx.groupType.findUniqueOrThrow({
        where: { name: "Benutzergruppe" },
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
          personId: person.id,
          roleId: role.id,
          state: "ACTIVE",
          validFrom: dateObject(dayOf()),
        },
      });
      const bundle = await tx.bundle.findUniqueOrThrow({
        where: { name: "Büro" },
      });
      await tx.grant.create({
        data: { recipientId: group.id, bundleId: bundle.id, scope: "GLOBAL" },
      });
      for (const permission of ["access.manage", "access.simulate"]) {
        await tx.grant.create({
          data: { recipientId: group.id, permission, scope: "GLOBAL" },
        });
      }
    });
  } finally {
    await db.onApplicationShutdown();
  }
}
void seed();
