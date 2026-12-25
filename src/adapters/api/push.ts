import { api } from './client';

/** Push is an extra of the device, switched on deliberately. It works only where the server offers it. */
const bytes = (base64: string) => Uint8Array.from(atob(base64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function currentPush(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function enablePush(key: string): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Mitteilungen sind für diese Seite nicht erlaubt. Du kannst das in den Einstellungen des Geräts ändern.');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
  const j = sub.toJSON();
  await api('POST', '/push', { endpoint: sub.endpoint, keys: j.keys, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
}

export async function disablePush(): Promise<void> {
  const sub = await currentPush();
  if (!sub) return;
  await api('DELETE', '/push', { endpoint: sub.endpoint });
  await sub.unsubscribe();
}
