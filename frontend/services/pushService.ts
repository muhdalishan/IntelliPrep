import { apiFetch } from "./apiClient";

// Browser push notifications: the service worker in /sw.js receives reminders the server pushes,
// even when IntelliPrep isn't open. The server's public VAPID key comes with the notification
// preferences; without it push isn't set up on the server.

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const keyBytes = (base64: string) => {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};

const registration = () => navigator.serviceWorker.register("/sw.js");

/** Whether this browser is currently subscribed. */
export const pushEnabledHere = async (): Promise<boolean> => {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration("/sw.js");
  return Boolean(await reg?.pushManager.getSubscription());
};

/** Asks permission, subscribes this browser and registers it with the server. */
export const enablePush = async (publicKey: string): Promise<void> => {
  if (!pushSupported()) throw new Error("This browser can't receive push notifications.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications are blocked. Allow them in your browser's site settings.");
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const subscription =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  const json = subscription.toJSON();
  await apiFetch<void>("/notifications/push/subscribe", {
    method: "POST",
    body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
  });
};

/** Stops push on this browser and forgets it on the server. */
export const disablePush = async (): Promise<void> => {
  const reg = pushSupported() ? await navigator.serviceWorker.getRegistration("/sw.js") : undefined;
  const subscription = await reg?.pushManager.getSubscription();
  if (!subscription) return;
  await apiFetch<void>("/notifications/push/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => undefined);
  await subscription.unsubscribe();
};
