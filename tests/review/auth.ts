import { setTimeout as delay } from 'node:timers/promises';
import { expect, type APIRequestContext } from '@playwright/test';

/** Review fixtures share one local IP and the real production auth-write quota.
 * Always perform a real login (including session replacement); retry only an
 * explicit throttling response, after the server's bounded Retry-After window.
 */
export async function loginFixture(request: APIRequestContext, email: string) {
  const login = () => request.post('/api/auth/login', { data: { email, password: 'VHouse-demo-2026' } });
  let response = await login();
  let waited = 0;
  let retries = 0;
  while (response.status() === 429 && retries < 2) {
    const header = response.headers()['retry-after'];
    const seconds = header && /^\d+$/.test(header) ? Number(header) : NaN;
    // The app advertises a maximum 60-second window; don't wait indefinitely
    // or hide a malformed throttling response.
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 60 || waited + seconds > 65) break;
    await response.dispose();
    waited += seconds;
    retries++;
    console.info(`Review fixture auth quota reached; honoring Retry-After: ${seconds}s.`);
    await delay(seconds * 1000);
    response = await login();
  }
  await expect(response).toBeOK();
}
