import type { Prisma } from "../generated/prisma/client";

// Exact license identifiers only. "Modified MIT" and community licenses have their own terms.
const openLicenses = new Set([
  "apache-2.0", "apache-2", "mit", "bsd-2-clause", "bsd-3-clause", "isc", "mpl-2.0", "unlicense",
  "gpl-2.0", "gpl-3.0", "agpl-3.0", "lgpl-2.1", "lgpl-3.0",
]);

const object = (value: Prisma.JsonValue) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

export function modelGroups(kind: string, value: Prisma.JsonValue) {
  const data = object(value);
  const groups: string[] = [];
  const license = String(data.license ?? "").trim().toLowerCase().replace(/\s+/g, "-");
  if (kind === "open-model") {
    if (openLicenses.has(license)) groups.push("open-source");
    else if (["", "other", "unknown", "unspecified"].includes(license)) groups.push("unknown");
    else groups.push("other-license");
    return groups;
  }
  if (data.openWeight === true) {
    groups.push("open-weights");
    if (openLicenses.has(license)) groups.push("open-source");
  } else if (data.openWeight === false) groups.push("closed");
  else groups.push("unknown");
  if (data.runsAtHome === true) groups.push("local");
  if (data.api === true) groups.push("api");
  if (data.reasoning === true) groups.push("reasoning");
  if (data.tools === true) groups.push("tools");
  if (Array.isArray(data.input) && data.input.includes("image")) groups.push("vision");
  return groups;
}

type Model = { name: string; company: string; data: Prisma.JsonValue };
const key = (name: string) => name.toLowerCase().replace(/[\s_-]/g, "");
const aliases: Record<string, string> = {
  googledeepmind: "google", metaai: "meta", "z.ai": "zhipuai", minimaxai: "minimax", thinkingmachineslab: "thinkingmachines",
};
const maker = (name: string) => aliases[key(name)] ?? key(name);

// Join on maker and complete model name. Never infer licensing from the coding agent or a family name.
export function benchmarkModels(data: Prisma.JsonValue, models: Model[]) {
  const { items } = object(data);
  if (!Array.isArray(items)) return data;
  const byName = new Map<string, Model | null>();
  for (const model of models) {
    const id = maker(model.company) + "/" + key(model.name);
    byName.set(id, byName.has(id) ? null : model);
  }
  return {
    items: items.map(item => {
      const row = object(item);
      if (typeof row.provider !== "string" || typeof row.model !== "string") return item;
      const provider = maker(row.provider);
      const name = key(row.model);
      const prefix = provider === "anthropic" ? "claude" : provider;
      const match = byName.get(provider + "/" + name) ?? byName.get(provider + "/" + prefix + name);
      if (!match) return { ...row, groups: ["unknown"] };
      return { ...row, groups: modelGroups("model", match.data), license: object(match.data).license };
    }),
  };
}
