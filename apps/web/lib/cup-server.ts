const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";
const freshFor = 5000;
let known = { enabled: true, at: 0 };
let loading: Promise<boolean> | undefined;

async function load() {
  try {
    const response = await fetch(new URL("/vibe/schedule", apiOrigin), { cache: "no-store", signal: AbortSignal.timeout(2000) });
    if (response.ok) known = { enabled: (await response.json() as { enabled?: boolean }).enabled !== false, at: Date.now() };
    // Without an answer, keep the last one and wait before asking again.
    else known = { ...known, at: Date.now() };
  } catch {
    known = { ...known, at: Date.now() };
  }
  return known.enabled;
}

/** Whether an admin has the cup switched on. Every page asks, so the answer is shared for a few seconds. */
export async function cupEnabled() {
  return Date.now() - known.at < freshFor ? known.enabled : cupEnabledNow();
}

/** The cup page itself never shows an old answer. */
export async function cupEnabledNow() {
  loading ??= load().finally(() => { loading = undefined; });
  return loading;
}
