export type ProjectLink = { url: string; label: string };
export type LinkPlatform = "google-play" | "app-store" | "bazaar" | "myket" | "github" | "telegram" | "instagram" | "youtube" | "linkedin" | "x" | "web";

const platforms: [LinkPlatform, string, RegExp][] = [
  ["google-play", "Google Play", /(^|\.)play\.google\.com$/],
  ["app-store", "App Store", /(^|\.)(apps|itunes)\.apple\.com$/],
  ["bazaar", "Bazaar", /(^|\.)cafebazaar\.ir$/],
  ["myket", "Myket", /(^|\.)myket\.ir$/],
  ["github", "GitHub", /(^|\.)github\.com$/],
  ["telegram", "Telegram", /(^|\.)(t\.me|telegram\.me)$/],
  ["instagram", "Instagram", /(^|\.)instagram\.com$/],
  ["youtube", "YouTube", /(^|\.)(youtube\.com|youtu\.be)$/],
  ["linkedin", "LinkedIn", /(^|\.)linkedin\.com$/],
  ["x", "X", /(^|\.)(x\.com|twitter\.com)$/],
];

/** Recognise a store or social platform from a link, falling back to its host name. */
export function linkPlatform(url: string): { platform: LinkPlatform; name: string } {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const match = platforms.find(([, , pattern]) => pattern.test(host));
    return match ? { platform: match[0], name: match[1] } : { platform: "web", name: host.replace(/^www\./, "") };
  } catch {
    return { platform: "web", name: url };
  }
}
