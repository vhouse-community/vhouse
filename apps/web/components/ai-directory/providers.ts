import { RiDeepseekFill, RiGrokAiFill, RiOpenaiFill, RiQwenAiFill, RiZhipuAiFill } from "react-icons/ri";
import {
  SiAnthropic, SiCursor, SiGithub, SiGoogle, SiHuggingface, SiMeta, SiMistralai, SiMoonshotai,
  SiOllama, SiOpencode, SiPerplexity, SiReplit, SiVercel, SiWindsurf,
} from "react-icons/si";

// Match complete catalog names only. A plugin mentioning Claude isn't an Anthropic product.
const providers = [
  { name: "Anthropic", icon: SiAnthropic, aliases: ["Claude", "Claude Code", "Claude Cowork", "Claude AI"] },
  { name: "OpenAI", icon: RiOpenaiFill, aliases: ["ChatGPT", "Codex", "OpenAI Codex", "Codex CLI", "DALL-E", "Sora"] },
  { name: "GitHub", icon: SiGithub, aliases: ["GitHub Copilot", "GitHub Copilot CLI"] },
  { name: "Google", icon: SiGoogle, aliases: ["Google DeepMind", "Gemini", "Google Gemini", "Gemini CLI", "Antigravity CLI", "Google Antigravity", "Google AI Studio", "NotebookLM"] },
  { name: "Meta", icon: SiMeta, aliases: ["Meta AI", "Muse Code"] },
  { name: "xAI", icon: RiGrokAiFill, aliases: ["Grok", "Grok Build"] },
  { name: "Cursor", icon: SiCursor, aliases: ["Cursor AI"] },
  { name: "Vercel", icon: SiVercel, aliases: ["v0", "v0 by Vercel"] },
  { name: "Mistral AI", icon: SiMistralai, aliases: ["Mistral", "Le Chat", "Mistral Vibe"] },
  { name: "Moonshot AI", icon: SiMoonshotai, aliases: ["Kimi", "Kimi Code"] },
  { name: "DeepSeek", icon: RiDeepseekFill },
  { name: "Qwen", icon: RiQwenAiFill, aliases: ["Qwen Code"] },
  { name: "Zhipu AI", icon: RiZhipuAiFill, aliases: ["Z.ai"] },
  { name: "Perplexity", icon: SiPerplexity, aliases: ["Perplexity AI"] },
  { name: "Hugging Face", icon: SiHuggingface },
  { name: "Ollama", icon: SiOllama },
  { name: "OpenCode", icon: SiOpencode },
  { name: "Windsurf", icon: SiWindsurf },
  { name: "Replit", icon: SiReplit, aliases: ["Replit Agent"] },
];

const key = (name: string) => name.toLowerCase().replace(/[ .-]/g, "");
const marks = new Map(providers.flatMap(provider =>
  [provider.name, ...(provider.aliases ?? [])].map(name => [key(name), provider] as const)));

export function providerFor(name: string, company?: string | null) {
  return marks.get(key(company ?? "")) ?? marks.get(key(name));
}
