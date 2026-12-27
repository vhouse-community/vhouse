// Shared taxonomy and normalization helpers for the AI tools directory.
// The TAAFT feature list is a snapshot of the public taxonomy returned by the
// official TAAFT MCP server; new features delivered at runtime are stored in
// ToolFeature rows and still work for filtering.

import { catalogCategoryNames } from "./directory/categories";

export const legacyToolCategories = {
  ide: "IDE",
  ide_plugin: "IDE plugin",
  cli: "Command line",
  app_builder: "App builder",
  agent: "Agent",
  code_review: "Code review",
  other: "Other",
} as const;

export const taaftFeatureNames: Record<string, string> = {
  "3d-generation": "3D Generation",
  ads: "Ads",
  agents: "Agents",
  "ai-news-tracker": "AI News Tracker",
  api: "API",
  appbuilder: "App Builder",
  "arhitecture-interior-design": "Arhitecture & Interior design",
  assistant: "Assistant",
  autocomplete: "Autocomplete",
  automation: "Automation",
  "background-removal": "Background Removal",
  "brand-strategy": "Brand Strategy",
  citations: "Citations",
  cli: "CLI",
  clipping: "Clipping",
  codeassist: "Code Assistant",
  "code-review": "Code Review",
  "companion-roleplay": "Companion & Roleplay",
  "computer-use": "Computer Use",
  "crawling-scrapping": "Crawling & Scrapping",
  "cv-data": "CV Data",
  cybersecurity: "Cybersecurity",
  "data-analysis": "Data Analysis",
  "deep-research": "Deep Research",
  denoise: "Denoise",
  "digital-personas": "Digital Personas",
  docs: "Docs",
  dubbing: "Dubbing",
  "e-commerce": "E-Commerce",
  education: "Education",
  email: "Email",
  "finanace-accounting": "Finance & Accounting",
  "fine-tuning": "Fine-tuning",
  "fitness-wellness": "Fitness & Wellness",
  "hotel-lobby": "Hotel Lobby",
  "hr-recruitment": "HR & Recruitment",
  "ai-ide": "IDE",
  imageedit: "Image Edit",
  imagegen: "Image Generation",
  "image-to-prompt": "Image to prompt",
  "image-understanding": "Image Understanding",
  inpainting: "Inpainting",
  "instant-file-search": "Instant file search",
  integrations: "Integrations",
  legal: "Legal",
  "lip-sync": "Lip Sync",
  mcp: "MCP",
  medical: "Medical",
  "meeting-intelligence": "Meeting Intelligence",
  memory: "Memory",
  "mobile-companion": "Mobile Companion",
  "music-generation": "Music Generation",
  newsletter: "Newsletter",
  "no-signup": "No Signup",
  "open-source": "Open Source",
  outpainting: "Outpainting",
  outreach: "Outreach",
  pdf: "PDF",
  podcast: "Podcast",
  "qa-automation": "QA Automation",
  realism: "Realism",
  realtime: "Realtime",
  rewrite: "Rewrite",
  "run-locally": "Runs Locally",
  "ai-search": "Search",
  seo: "SEO",
  slides: "Slides",
  "soc-2-compliance": "SOC 2 Compliance",
  "social-media": "Social Media",
  "song-dubbing": "Song dubbing",
  "sound-creation": "Sound Creation",
  speechapi: "Speech API",
  spreadsheets: "Spreadsheets",
  sql: "SQL",
  "stocks-investing": "Stocks & Investing",
  stt: "STT",
  styling: "Styling",
  support: "Support",
  svg: "SVG",
  synthid: "SynthID",
  "teaching-humans": "Teaching Humans",
  "team-collaboration": "Team Collaboration",
  "text-generation": "Text Generation",
  thumbnails: "Thumbnails",
  transcription: "Transcription",
  translation: "Translation",
  tts: "TTS",
  upscaling: "Upscaling",
  "video-avatars": "Video Avatars",
  videoedit: "Video Edit",
  videogen: "Video Generation",
  "video-understanding": "Video Understanding",
  "viral-baseball-trend": "Viral baseball trend",
  "visual-creation": "Visual Creation",
  voiceclone: "Voice Cloning",
  "web-browsing": "Web browsing",
  writing: "Writing",
};

export const toolCategorySlugs = [
  ...new Set([...Object.keys(legacyToolCategories), ...Object.keys(taaftFeatureNames), ...Object.keys(catalogCategoryNames)]),
] as const;

export const toolPricingSlugs = ["free", "freemium", "paid", "open_source", "trial", "contact"] as const;

export function toolCategoryLabel(slug: string): string {
  if (slug in legacyToolCategories) return legacyToolCategories[slug as keyof typeof legacyToolCategories];
  return taaftFeatureNames[slug] ?? catalogCategoryNames[slug] ?? featureSlugToLabel(slug);
}

function featureSlugToLabel(slug: string) {
  return slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function toolCategoryLabelFor(slug: string): string {
  if (slug in legacyToolCategories) return legacyToolCategories[slug as keyof typeof legacyToolCategories];
  return taaftFeatureNames[slug] ?? catalogCategoryNames[slug] ?? featureSlugToLabel(slug);
}

export function normalizeToolPricing(model: string | null | undefined, openSource = false): (typeof toolPricingSlugs)[number] {
  if (openSource) return "open_source";
  const value = (model ?? "").trim().toLowerCase();
  if ((toolPricingSlugs as readonly string[]).includes(value)) return value as (typeof toolPricingSlugs)[number];
  if (value === "freeonly" || value === "free" || value.startsWith("free") && !value.startsWith("freemium")) return "free";
  if (value === "freemium") return "freemium";
  if (value === "trial" || value === "free_trial" || value === "free-trial") return "trial";
  if (value === "paidonly" || value === "paid") return "paid";
  if (value === "open_source" || value === "opensource") return "open_source";
  if (value === "nopricing" || value === "request" || value === "contact" || value === "enterprise" || value === "custom") return "contact";
  return "contact";
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064A\u06CC]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u200c\u200f\u200e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Paths under /tools that belong to pages, not to tools. */
export const reservedToolSlugs = new Set(["advisor", "ai", "benchmarks", "companies", "compare", "hardware", "iran", "leaderboard", "meta", "models", "new", "news", "skills"]);

export function slugifyTool(value: string, maxLength = 80): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
  return slug || "tool";
}

export function taskSlugFor(task: string): string {
  return slugifyTool(task, 72);
}

export function toolSearchText(parts: Array<string | null | undefined>): string {
  return normalizeSearchText(parts.filter(Boolean).join(" "));
}

const taskRules: Array<[RegExp, string]> = [
  [/\b(3d|mesh|text to 3d|image to 3d)\b/, "3d-generation"],
  [/\b(lip ?sync|dubbing|song dubbing)\b/, "lip-sync"],
  [/\b(voice ?clon|voice clone|clone voice)\b/, "voiceclone"],
  [/\b(text to speech|tts|narration|speech synthesis)\b/, "tts"],
  [/\b(stt|speech to text|transcrib\w*|transcription|subtitle|caption)\b/, "transcription"],
  [/\b(sound effect|sound creation|sound design|audio sfx)\b/, "sound-creation"],
  [/\b(podcasts?)\b/, "podcast"],
  [/\b(song|music|melod|sing|singer|beat making|compose|composer|soundtrack)\b/, "music-generation"],
  [/\b(video clipping|clip long|clipping|shorts? from)\b/, "clipping"],
  [/\b(video avatar|avatar video|talking head|video avatars)\b/, "video-avatars"],
  [/\b(video understanding|video analysis)\b/, "video-understanding"],
  [/\b(video generat|text to video|image to video|ai video|videos?|short videos?|faceless videos?|music videos?|viral videos?)\b/, "videogen"],
  [/\b(video edit|video editing|video editor|edit videos?|video enhancement)\b/, "videoedit"],
  [/\b(background remov|remove background)\b/, "background-removal"],
  [/\b(upscal\w*|enhance image|super resolution)\b/, "upscaling"],
  [/\b(inpaint\w*)\b/, "inpainting"],
  [/\b(outpaint\w*)\b/, "outpainting"],
  [/\b(image to prompt|prompt from image|reverse prompt)\b/, "image-to-prompt"],
  [/\b(image understanding|vision|analy[sz]e images?|image analysis|ocr)\b/, "image-understanding"],
  [/\b(image edit\w*|photo edit\w*|photo retouch|photo restoration)\b/, "imageedit"],
  [/\b(image generat|photo generat|art generat|picture generat|text to image|illustration|logo generat|images?)\b/, "imagegen"],
  [/\b(denois\w*|noise removal)\b/, "denoise"],
  [/\b(thumbnails?)\b/, "thumbnails"],
  [/\b(svg)\b/, "svg"],
  [/\b(digital persona|persona)\b/, "digital-personas"],
  [/\b(stocks?|investing|trading|crypto)\b/, "stocks-investing"],
  [/\b(accounting|finance|invoice|bookkeeping|expense)\b/, "finanace-accounting"],
  [/\b(legal|contract|laws?|compliance)\b/, "legal"],
  [/\b(medical|health|symptom|diagnos\w*)\b/, "medical"],
  [/\b(fitness|workout|wellness|nutrition)\b/, "fitness-wellness"],
  [/\b(recruit\w*|hiring|resume screening|candidate|hr)\b/, "hr-recruitment"],
  [/\b(resumes?|cv builder|cv data|curriculum vitae|job search)\b/, "cv-data"],
  [/\b(customer support|helpdesk|support|ticket|receptionist)\b/, "support"],
  [/\b(social media|instagram|twitter|linkedin|facebook|tiktok post)\b/, "social-media"],
  [/\b(advertis\w*|ad copy|ads? copy|ad campaign|ppc|ads?)\b/, "ads"],
  [/\b(outreach|cold email|lead generation|sales)\b/, "outreach"],
  [/\b(newsletter)\b/, "newsletter"],
  [/\b(brand strateg\w*|branding|brand name|marketing)\b/, "brand-strategy"],
  [/\b(seo|search engine optimization|backlink|keyword research|ai visibility)\b/, "seo"],
  [/\b(email|inbox|gmail)\b/, "email"],
  [/\b(meeting notes|meetings?|notes from call|call summar\w*|standup)\b/, "meeting-intelligence"],
  [/\b(deep research|literature review)\b/, "deep-research"],
  [/\b(citations?|references?|academic)\b/, "citations"],
  [/\b(studying|study|student|learn\w*|tutor\w*|course|homework|education|interview preparation)\b/, "education"],
  [/\b(teaching humans|teach|explain)\b/, "teaching-humans"],
  [/\b(translat\w*|locali[sz]ation)\b/, "translation"],
  [/\b(rewrite|paraphrase|rephrase|summari[sz]\w*|humaniz\w*)\b/, "rewrite"],
  [/\b(writing|write|copywriting|blog|article|essay|story|stories|content|script)\b/, "writing"],
  [/\b(text generation|text generat\w*|llm|prompt\w*|large language models?)\b/, "text-generation"],
  [/\b(pdf|document chat|chat with pdf)\b/, "pdf"],
  [/\b(docs?|documentation|notes?|knowledge bases?|knowledge base)\b/, "docs"],
  [/\b(spreadsheets?|excel|google sheets|formula)\b/, "spreadsheets"],
  [/\b(sql|database query|text to sql)\b/, "sql"],
  [/\b(data analysis|analytics|data science|data visuali[sz]ation|chart|dashboard)\b/, "data-analysis"],
  [/\b(presentations?|slides|deck|powerpoint)\b/, "slides"],
  [/\b(code reviews?|pull request|pr review|static analysis|code analysis)\b/, "code-review"],
  [/\b(qa|testing|test automation|bug reports?)\b/, "qa-automation"],
  [/\b(ide|code editor|autocomplete)\b/, "ai-ide"],
  [/\b(code assistant|coding|vibe coding|code generat\w*|pair program\w*|refactor\w*|debug\w*|code completion)\b/, "codeassist"],
  [/\b(cli|command line|terminal)\b/, "cli"],
  [/\b(app builder|no code app|website builder|web app builder|landing pages?|apps|websites?)\b/, "appbuilder"],
  [/\b(apis?|sdk|endpoint)\b/, "api"],
  [/\b(mcp|model context protocol)\b/, "mcp"],
  [/\b(computer use|browser agent|desktop agent)\b/, "computer-use"],
  [/\b(agents?|agentic|multi-agent|autonomous)\b/, "agents"],
  [/\b(automation|automate|workflows?)\b/, "automation"],
  [/\b(integrations?|connect apps|zapier)\b/, "integrations"],
  [/\b(run locally|local llm|offline|self.hosted|self hosted)\b/, "run-locally"],
  [/\b(web browsing|browse the web|web scraping|crawler|crawling|scraping)\b/, "crawling-scrapping"],
  [/\b(ai search|search|answer engine|research)\b/, "ai-search"],
  [/\b(cyber\w*|security|vulnerability|threat)\b/, "cybersecurity"],
  [/\b(interior|architecture|architectural|floor plan|room design|home design)\b/, "arhitecture-interior-design"],
  [/\b(style transfer|styling|fashion|outfit)\b/, "styling"],
  [/\b(visual creation|visual design|graphic design|design)\b/, "visual-creation"],
  [/\b(e-?commerce|online store|product description|shopify)\b/, "e-commerce"],
  [/\b(team collaboration|collaboration|project management|team)\b/, "team-collaboration"],
  [/\b(memory|remember|second brain)\b/, "memory"],
  [/\b(file search|instant file search)\b/, "instant-file-search"],
  [/\b(roleplay|companion|character chat|chatting)\b/, "companion-roleplay"],
  [/\b(news|news tracker|headlines)\b/, "ai-news-tracker"],
  [/\b(realism|photorealistic)\b/, "realism"],
  [/\b(realtime|real-time)\b/, "realtime"],
  [/\b(assistant|chatgpt|chatbots?|general purpose|ai chat|chat|messages?|messenger|productivity)\b/, "assistant"],
  [/\b(speech|voice|audio)\b/, "sound-creation"],
  [/\b(compliance|soc 2|audit)\b/, "soc-2-compliance"],
  [/\b(recommendation|recommender)\b/, "ai-search"],
  [/\b(hotel|lobby|hospitality)\b/, "hotel-lobby"],
  [/\b(synthid|watermark|content detection|ai detection)\b/, "synthid"],
];

const featureNameAliases = new Map<string, string>();
for (const [slug, name] of Object.entries(taaftFeatureNames)) {
  featureNameAliases.set(normalizeSearchText(name), slug);
}

// Common TAAFT task names that are not identical to a feature name. Exact
// matches run before the broader keyword rules so "Image editing" never falls
// through to the generic image generation rule.
const taskAliases: Record<string, string> = {
  "3d": "3d-generation",
  "3d objects": "3d-generation",
  "3d models": "3d-generation",
  "ads": "ads",
  "advertising": "ads",
  "video ads": "ads",
  "agents": "agents",
  "ai agents": "agents",
  "voice agents": "agents",
  "agent management": "agents",
  "agents & assistants": "agents",
  "api": "api",
  "apis": "api",
  "api management": "api",
  "apps": "appbuilder",
  "apps & websites": "appbuilder",
  "websites": "appbuilder",
  "website builder": "appbuilder",
  "web development": "appbuilder",
  "landing pages": "appbuilder",
  "no code": "appbuilder",
  "assistant": "assistant",
  "ai assistant": "assistant",
  "personal assistant": "assistant",
  "ai workspace": "assistant",
  "productivity": "assistant",
  "chat": "assistant",
  "chatting": "assistant",
  "chatbots": "assistant",
  "chatbot": "assistant",
  "messages": "assistant",
  "messenger": "assistant",
  "general purpose": "assistant",
  "automation": "automation",
  "workflow": "automation",
  "workflows": "automation",
  "task automation": "automation",
  "workflow automation": "automation",
  "branding": "brand-strategy",
  "brand strategy": "brand-strategy",
  "marketing": "brand-strategy",
  "marketing strategy": "brand-strategy",
  "background removal": "background-removal",
  "remove background": "background-removal",
  "code": "codeassist",
  "coding": "codeassist",
  "vibe coding": "codeassist",
  "code assistant": "codeassist",
  "code generation": "codeassist",
  "code reviews": "code-review",
  "code review": "code-review",
  "code analysis": "code-review",
  "cli": "cli",
  "command line": "cli",
  "companions": "companion-roleplay",
  "ai companions": "companion-roleplay",
  "roleplay": "companion-roleplay",
  "computer use": "computer-use",
  "browser automation": "computer-use",
  "crawling": "crawling-scrapping",
  "scraping": "crawling-scrapping",
  "web scraping": "crawling-scrapping",
  "cybersecurity": "cybersecurity",
  "ai security": "cybersecurity",
  "security": "cybersecurity",
  "data analysis": "data-analysis",
  "analytics": "data-analysis",
  "data visualization": "data-analysis",
  "business intelligence": "data-analysis",
  "deep research": "deep-research",
  "research": "deep-research",
  "denoising": "denoise",
  "design": "visual-creation",
  "graphic design": "visual-creation",
  "logo design": "visual-creation",
  "logos": "visual-creation",
  "logo": "visual-creation",
  "ui design": "visual-creation",
  "ux design": "visual-creation",
  "documentation": "docs",
  "documents": "docs",
  "notes": "docs",
  "knowledge base": "docs",
  "knowledge bases": "docs",
  "dubbing": "dubbing",
  "e-commerce": "e-commerce",
  "ecommerce": "e-commerce",
  "online store": "e-commerce",
  "education": "education",
  "learning": "education",
  "tutoring": "education",
  "interview preparation": "education",
  "job search": "cv-data",
  "resume": "cv-data",
  "resumes": "cv-data",
  "resume optimization": "cv-data",
  "cv": "cv-data",
  "accounting": "finanace-accounting",
  "finance": "finanace-accounting",
  "invoices": "finanace-accounting",
  "bookkeeping": "finanace-accounting",
  "model compression": "fine-tuning",
  "model training": "fine-tuning",
  "fine-tuning": "fine-tuning",
  "fine tuning": "fine-tuning",
  "fitness": "fitness-wellness",
  "wellness": "fitness-wellness",
  "mental health": "fitness-wellness",
  "hotel lobby": "hotel-lobby",
  "hotels": "hotel-lobby",
  "hospitality": "hotel-lobby",
  "recruiting": "hr-recruitment",
  "recruitment": "hr-recruitment",
  "hr": "hr-recruitment",
  "ide": "ai-ide",
  "code editor": "ai-ide",
  "image editing": "imageedit",
  "photo editing": "imageedit",
  "photo restoration": "imageedit",
  "image generation": "imagegen",
  "images": "imagegen",
  "photos": "imagegen",
  "product images": "imagegen",
  "image to prompt": "image-to-prompt",
  "image understanding": "image-understanding",
  "ocr": "image-understanding",
  "inpainting": "inpainting",
  "outpainting": "outpainting",
  "integrations": "integrations",
  "api integrations": "integrations",
  "legal": "legal",
  "contracts": "legal",
  "law": "legal",
  "lip sync": "lip-sync",
  "mcp": "mcp",
  "mcp servers": "mcp",
  "medical": "medical",
  "health": "medical",
  "meeting notes": "meeting-intelligence",
  "meeting intelligence": "meeting-intelligence",
  "meetings": "meeting-intelligence",
  "memory": "memory",
  "mobile companion": "mobile-companion",
  "music": "music-generation",
  "music generation": "music-generation",
  "songs": "music-generation",
  "song generation": "music-generation",
  "news": "ai-news-tracker",
  "news tracker": "ai-news-tracker",
  "newsletter": "newsletter",
  "email": "email",
  "email marketing": "email",
  "inbox": "email",
  "outreach": "outreach",
  "sales": "outreach",
  "lead generation": "outreach",
  "cold email": "outreach",
  "crm": "outreach",
  "pdf": "pdf",
  "podcast": "podcast",
  "podcasts": "podcast",
  "presentation": "slides",
  "presentations": "slides",
  "slides": "slides",
  "slides & presentations": "slides",
  "qa": "qa-automation",
  "testing": "qa-automation",
  "test automation": "qa-automation",
  "bug reports": "qa-automation",
  "realism": "realism",
  "realtime": "realtime",
  "real-time": "realtime",
  "rewrite": "rewrite",
  "paraphrasing": "rewrite",
  "summarization": "rewrite",
  "text humanization": "rewrite",
  "run locally": "run-locally",
  "local ai": "run-locally",
  "self hosted": "run-locally",
  "offline": "run-locally",
  "seo": "seo",
  "seo content": "seo",
  "ai visibility": "seo",
  "keyword research": "seo",
  "slides creation": "slides",
  "social media": "social-media",
  "social media marketing": "social-media",
  "instagram": "social-media",
  "social media management": "social-media",
  "sound effects": "sound-creation",
  "sound creation": "sound-creation",
  "speech api": "speechapi",
  "spreadsheets": "spreadsheets",
  "excel": "spreadsheets",
  "google sheets": "spreadsheets",
  "sql": "sql",
  "database query": "sql",
  "stocks": "stocks-investing",
  "investing": "stocks-investing",
  "trading": "stocks-investing",
  "crypto": "stocks-investing",
  "stt": "stt",
  "speech to text": "transcription",
  "transcription": "transcription",
  "transcribe": "transcription",
  "dictation": "transcription",
  "subtitles": "transcription",
  "captions": "transcription",
  "styling": "styling",
  "fashion": "styling",
  "outfit": "styling",
  "support": "support",
  "customer support": "support",
  "helpdesk": "support",
  "ai receptionist": "support",
  "svg": "svg",
  "synthid": "synthid",
  "ai detection": "synthid",
  "watermark": "synthid",
  "content detection": "synthid",
  "teaching": "teaching-humans",
  "teaching humans": "teaching-humans",
  "team collaboration": "team-collaboration",
  "collaboration": "team-collaboration",
  "project management": "team-collaboration",
  "text generation": "text-generation",
  "large language models": "text-generation",
  "llms": "text-generation",
  "llm": "text-generation",
  "prompt engineering": "text-generation",
  "prompt": "text-generation",
  "prompts": "text-generation",
  "thumbnails": "thumbnails",
  "youtube thumbnails": "thumbnails",
  "transcription & captions": "transcription",
  "translation": "translation",
  "translations": "translation",
  "live translations": "translation",
  "video translation": "translation",
  "tts": "tts",
  "text to speech": "tts",
  "speech synthesis": "tts",
  "voiceover": "tts",
  "voice over": "tts",
  "upscaling": "upscaling",
  "image upscaling": "upscaling",
  "video avatars": "video-avatars",
  "avatars": "video-avatars",
  "ai avatars": "video-avatars",
  "talking heads": "video-avatars",
  "video editing": "videoedit",
  "video editor": "videoedit",
  "video enhancement": "videoedit",
  "video generation": "videogen",
  "videos": "videogen",
  "video": "videogen",
  "short videos": "videogen",
  "faceless videos": "videogen",
  "music videos": "videogen",
  "viral videos": "videogen",
  "image to video": "videogen",
  "text to video": "videogen",
  "video prompts": "videogen",
  "video understanding": "video-understanding",
  "voice cloning": "voiceclone",
  "voice clone": "voiceclone",
  "web browsing": "web-browsing",
  "crawling & scraping": "crawling-scrapping",
  "writing": "writing",
  "content": "writing",
  "content writing": "writing",
  "copywriting": "writing",
  "blogging": "writing",
  "blog": "writing",
  "script writing": "writing",
  "product descriptions": "writing",};

const flagFeatureSlugs = new Set(["no-signup", "open-source", "run-locally"]);

export function resolvePrimaryCategory(
  task: string | null | undefined,
  featureSlugs: string[] = [],
  featureCounts: Record<string, number> = {},
): string | null {
  const raw = (task ?? "").trim();
  const norm = normalizeSearchText(raw);
  if (norm) {
    const exact = featureNameAliases.get(norm) ?? taskAliases[norm];
    if (exact) return exact;
    for (const [pattern, slug] of taskRules) {
      if (pattern.test(norm)) return slug;
    }
  }
  const candidates = featureSlugs.filter((slug) => slug in taaftFeatureNames && !flagFeatureSlugs.has(slug));
  if (!candidates.length) {
    const only = featureSlugs.filter((slug) => !flagFeatureSlugs.has(slug));
    return only.length === 1 ? only[0] : null;
  }
  return [...candidates].sort((a, b) => (featureCounts[b] ?? 0) - (featureCounts[a] ?? 0) || a.localeCompare(b))[0];
}

export function isFlagFeature(slug: string) {
  return flagFeatureSlugs.has(slug);
}

export function ratingScore(rating: number | null | undefined, ratingCount = 0): number {
  if (rating === null || rating === undefined || !Number.isFinite(rating)) return 0;
  return Math.round((Math.max(0, Math.min(5, rating)) * 100 + Math.log10(ratingCount + 1) * 2) * 100) / 100;
}

export function popularityScore(input: {
  rating?: number | null;
  ratingCount?: number;
  featured?: boolean;
  sota?: boolean;
  sourceRank?: number | null;
  voteCount?: number;
  saveCount?: number;
  /** Editorial weight from 1 to 10 and monthly ranking position, from the open catalog. */
  weight?: number;
  leaderboardRank?: number | null;
}): number {
  const rating = input.rating ?? 0;
  const rank = input.sourceRank ?? null;
  const rankBoost = rank === null ? 0 : Math.max(0, 25 - Math.log10(rank + 10) * 6);
  const score = rating * 100
    // Ranked tools keep the ranking's order; the coarse weight only sorts the rest.
    + (input.leaderboardRank ? Math.max(500, 2000 - input.leaderboardRank * 5) : (input.weight ?? 0) * 40)
    + Math.log10((input.ratingCount ?? 0) + 1) * 8
    + (input.featured ? 40 : 0)
    + (input.sota ? 25 : 0)
    + rankBoost
    + Math.log10((input.voteCount ?? 0) + 1) * 4
    + Math.log10((input.saveCount ?? 0) + 1) * 4;
  return Math.round(score * 100) / 100;
}

export function taaftSourceAttribution() {
  return {
    name: "There's An AI For That",
    url: "https://theresanaiforthat.com/",
    mcpUrl: "https://theresanaiforthat.com/mcp/",
  };
}
