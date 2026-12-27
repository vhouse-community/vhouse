export const iranAccessStatuses = ["verified", "restricted", "offline", "unknown", "stale"] as const;
type IranAccessStatus = (typeof iranAccessStatuses)[number];

type Review = {
  name: string;
  aliases?: string[];
  hosts: string[];
  checkedAt: string;
  status: Exclude<IranAccessStatus, "stale">;
  basis: "provider" | "connection";
  source: string;
  note: string;
};

const openAi = "https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories";
const anthropic = "https://www.anthropic.com/legal/supported-regions";
const googleAi = "https://ai.google.dev/gemini-api/docs/available-regions";
const notListed = "Iran is absent from the provider’s list of supported regions.";
const checkedAt = "2026-12-27";

// Update the date on each entry only after rechecking its source. Use a connection
// review for a positive claim about using an online service from a network in Iran.
export const iranAccessReviews: Review[] = [
  { name: "ChatGPT", hosts: ["chatgpt.com", "chat.openai.com"], checkedAt, basis: "provider", status: "restricted", source: openAi, note: notListed },
  { name: "OpenAI API", hosts: ["platform.openai.com", "openai.com"], checkedAt, basis: "provider", status: "restricted", source: openAi, note: notListed },
  { name: "Claude", aliases: ["Claude AI"], hosts: ["claude.ai", "anthropic.com"], checkedAt, basis: "provider", status: "restricted", source: anthropic, note: notListed },
  { name: "Claude Code", hosts: ["claude.ai", "anthropic.com", "code.claude.com", "claude.com"], checkedAt, basis: "provider", status: "restricted", source: "https://code.claude.com/docs/en/setup", note: "The setup guide points to Anthropic’s supported regions for location requirements." },
  { name: "Google AI Studio", hosts: ["aistudio.google.com", "ai.google.dev"], checkedAt, basis: "provider", status: "restricted", source: googleAi, note: notListed },
  { name: "Gemini API", hosts: ["ai.google.dev", "aistudio.google.com"], checkedAt, basis: "provider", status: "restricted", source: googleAi, note: notListed },
  { name: "Gemini web app", aliases: ["Gemini", "Google Gemini"], hosts: ["gemini.google.com"], checkedAt, basis: "provider", status: "restricted", source: "https://support.google.com/gemini/answer/13575153?hl=en", note: notListed },
  { name: "NotebookLM", aliases: ["Google NotebookLM", "Gemini Notebook"], hosts: ["notebooklm.google.com", "notebooklm.google", "gemini.google.com"], checkedAt, basis: "provider", status: "unknown", source: "https://support.google.com/notebooklm/answer/16164461?hl=en", note: "The guide describes regional availability. Access in Iran needs further evidence." },
  { name: "Ollama", hosts: ["ollama.com", "ollama.ai", "docs.ollama.com"], checkedAt, basis: "provider", status: "offline", source: "https://docs.ollama.com/faq", note: "Local-only mode supports running models on your device. Initial downloads and cloud features depend on connectivity." },
  { name: "LM Studio", hosts: ["lmstudio.ai"], checkedAt, basis: "provider", status: "offline", source: "https://lmstudio.ai/docs/app/offline", note: "Downloaded models can run offline. Getting the app, runtimes and models requires separate access." },
];

const reviewMaxAge = 90 * 24 * 60 * 60 * 1000;

export function publicIranReview({ name, checkedAt, status, basis, source, note }: Review, now = Date.now()) {
  const age = now - Date.parse(checkedAt);
  return {
    name, checkedAt, basis, source, note,
    status: (age >= reviewMaxAge ? "stale" : age < 0 || !Number.isFinite(age) || (status === "verified" && basis !== "connection")
      ? "unknown" : status) as IranAccessStatus,
  };
}

const normalizeName = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
const reviewsByName = new Map(iranAccessReviews.flatMap((review) =>
  [review.name, ...(review.aliases ?? [])].map((name) => [normalizeName(name), review] as const)));

export function findIranReview(tool: { name: string; website: string }) {
  const review = reviewsByName.get(normalizeName(tool.name));
  if (!review) return null;
  try {
    const host = new URL(tool.website).hostname.replace(/^www\./, "");
    return review.hosts.includes(host) ? publicIranReview(review) : null;
  } catch {
    return null;
  }
}
