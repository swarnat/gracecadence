import { writeFileSync } from "node:fs";
import { createApp, describeApi } from "./server";

async function run() {
  const app = await createApp(false);
  writeFileSync(
    "openapi.json",
    JSON.stringify(describeApi(app), null, 2) + "\n",
  );
  await app.close();
}
void run();
