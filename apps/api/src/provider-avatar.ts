import type { Database } from "./database";
import { normalizeProviderAvatar } from "./media-validation";

type Provider = "google" | "github";
const maxAvatarDownload = 1024 * 1024;

// Only URLs from cryptographically verified Google ID tokens and the
// authenticated GitHub profile response are passed here. Restrict the CDN
// independently as a defense against unexpected claims, redirects and SSRF.
function providerAvatarUrl(provider: Provider, value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
    const host = url.hostname;
    const allowed = provider === "google"
      ? /^lh[1-9][0-9]*\.googleusercontent\.com$/.test(host)
      : host === "avatars.githubusercontent.com" || /^avatars[0-9]+\.githubusercontent\.com$/.test(host);
    return allowed ? url : null;
  } catch { return null; }
}

async function fetchAvatar(provider: Provider, value: unknown) {
  const url = providerAvatarUrl(provider, value);
  if (!url) return null;
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(2500),
    headers: { Accept: "image/webp,image/jpeg,image/png,image/gif" },
  });
  const length = response.headers.get("content-length");
  if (!response.ok || !response.body || (length != null && Number(length) > maxAvatarDownload)) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > maxAvatarDownload) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(next.value);
    }
  } finally { reader.releaseLock(); }
  return normalizeProviderAvatar(Buffer.concat(chunks));
}

export async function importProviderAvatar(database: Database, userId: string, provider: Provider, url: unknown) {
  try {
    if (!providerAvatarUrl(provider, url)) return;
    const user = await database.user.findUnique({
      where: { id: userId },
      select: { avatarMimeType: true, avatarImportDisabled: true },
    });
    if (!user || user.avatarMimeType || user.avatarImportDisabled) return;
    const image = await fetchAvatar(provider, url);
    if (!image) return;
    // A concurrent user upload/removal has priority; never overwrite or
    // restore an explicitly removed avatar.
    await database.user.updateMany({
      where: { id: userId, avatarData: null, avatarMimeType: null, avatarImportDisabled: false },
      data: image,
    });
  } catch {
    // Provider image fetch/decoder/optional profile write must not prevent login.
  }
}
