"use client";

import { useState } from "react";
import { providerFor } from "./providers";
import styles from "./directory.module.css";

const tones = ["lime", "cyan", "violet", "orange", "rose"] as const;

function tone(name: string) {
  let hash = 0;
  for (const letter of name) hash = (hash * 31 + (letter.codePointAt(0) ?? 0)) >>> 0;
  return tones[hash % tones.length];
}

/** Prefer a local provider mark, then a cached site icon, then a monogram. */
export function Logo({ kind = "tool", slug, name, company, size = "medium" }: {
  /** "none" skips the site icon request. */
  company?: string | null;
  kind?: "tool" | "company" | "none";
  slug: string;
  name: string;
  size?: "small" | "medium" | "large";
}) {
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  // Official mark from https://mini-swe-agent.com/latest/assets/mini_square.svg
  if (name.toLowerCase() === "mini-swe-agent") {
    return (
      <span className={styles.logo} data-size={size} data-provider="SWE-agent" data-ready aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/mini-swe-agent.svg" width={48} height={48} alt="" />
      </span>
    );
  }
  const provider = providerFor(name, company);
  if (provider) {
    return (
      <span className={styles.logo} data-size={size} data-provider={provider.name} aria-hidden>
        <provider.icon size="58%" />
      </span>
    );
  }
  const letter = /[\p{L}\p{N}]/u.exec(name)?.[0]?.toUpperCase() ?? "?";
  return (
    <span className={styles.logo} data-size={size} data-tone={tone(name)} data-ready={state === "ready" || undefined} aria-hidden>
      <span>{letter}</span>
      {kind !== "none" && slug && state !== "missing" && (
        // The icon can finish loading before hydration, so the ref checks for that as well.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/ai/logos/${kind}/${encodeURIComponent(slug)}`} alt="" loading="lazy" decoding="async" width={48} height={48}
          ref={(image) => {
            if (image?.complete && state === "loading") setState(image.naturalWidth > 0 ? "ready" : "missing");
          }}
          onLoad={() => setState("ready")} onError={() => setState("missing")} />
      )}
    </span>
  );
}
