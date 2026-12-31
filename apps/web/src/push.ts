import { api, result } from "./api";

/** Browsers offer it only with a service worker; iOS only for installed apps. */
export const pushSupported = () =>
  "serviceWorker" in navigator &&
  "PushManager" in globalThis &&
  "Notification" in globalThis;

/** The subscription of this browser. */
export async function currentSubscription() {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** The answer of the person to the question of the browser. */
export const allowHints = async () =>
  (await Notification.requestPermission()) === "granted";

/**
 * Whether hints can arrive here. Without an installed service worker, for
 * example on a development server, waiting for one would never end.
 */
export const pushInstalled = async () =>
  !!(await navigator.serviceWorker.getRegistration());

/** Has this browser show hints for the signed-in person. */
export async function subscribeDevice(publicKey: string) {
  const { pushManager } = await navigator.serviceWorker.ready;
  // A subscription belongs to the key it was made with.
  await (await pushManager.getSubscription())?.unsubscribe();
  const subscription = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  const { endpoint, keys } = subscription.toJSON();
  await result(
    api.POST("/api/notifications/devices", {
      body: {
        endpoint: endpoint ?? "",
        keys: { p256dh: keys?.p256dh ?? "", auth: keys?.auth ?? "" },
      },
    }),
  ).catch(async (error: unknown) => {
    await subscription.unsubscribe();
    throw error;
  });
}

/**
 * Ends the hints in this browser, for example before somebody else signs in.
 * The server forgets the device with the next message at the latest.
 */
export async function unsubscribeDevice() {
  await (await currentSubscription())?.unsubscribe();
}
