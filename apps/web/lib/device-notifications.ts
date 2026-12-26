export type DevicePushSupport = 'ready' | 'install' | 'unsupported';

export function browserPushSupport(): DevicePushSupport {
  const mobileApple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & {standalone?:boolean}).standalone === true;
  if (mobileApple && !standalone) return 'install';
  return window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    ? 'ready' : 'unsupported';
}

export function pushApplicationKey(key: string) {
  const padded = key.replace(/-/g,'+').replace(/_/g,'/') + '='.repeat((4-key.length%4)%4);
  return Uint8Array.from(atob(padded), char=>char.charCodeAt(0));
}

async function browserPushDigest(value: string) {
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

export function browserEndpointHash(endpoint: string) { return browserPushDigest(new URL(endpoint).href); }

export async function browserSubscriptionFingerprint(subscription: PushSubscription) {
  const data=subscription.toJSON();
  if(!data.endpoint||!data.keys?.p256dh||!data.keys?.auth)return undefined;
  return browserPushDigest(new URL(data.endpoint).href+'\n'+data.keys.p256dh.replace(/=+$/,'')+'\n'+data.keys.auth.replace(/=+$/,''));
}

export async function setDeviceBadge(count: number) {
  const badge = navigator as Navigator & {setAppBadge?:(count:number)=>Promise<void>;clearAppBadge?:()=>Promise<void>};
  try {
    if (count > 0 && typeof Notification !== 'undefined' && Notification.permission === 'granted') await badge.setAppBadge?.(count);
    else await badge.clearAppBadge?.();
  } catch { /* OS badging is optional; the authoritative inbox still works. */ }
}

export async function clearLocalNoticeVisuals(registration?: ServiceWorkerRegistration) {
  await setDeviceBadge(0);
  try {
    const reg=registration??await navigator.serviceWorker?.getRegistration();
    for(const notification of await reg?.getNotifications()??[]) {
      if (notification.tag.startsWith('vhouse-notice-')) notification.close();
    }
  } catch { /* No local permission, worker, or visible notice. */ }
}
