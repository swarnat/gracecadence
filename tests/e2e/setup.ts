import { startEnvironment } from "../../apps/api/test/environment";

export default async function setup() {
  const env = await startEnvironment();
  process.env.GEMEINDE_E2E_URL = env.url;
  process.env.GEMEINDE_E2E_MAIL = env.mailUrl;
  return env.stop;
}
