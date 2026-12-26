import type snapshot from "./terminal.json";

// Terminal-Bench 4.1, all efforts, 26 Dec 2026. Scores and pass@k are percentages.
// https://www.tbench.ai/?version=4.1&efforts=all
const colors: Record<string, string> = {
  "GitHub Copilot": "#9775ed",
  "Claude Code": "#db7959",
  Codex: "#25b58e",
  "Antigravity CLI": "#528cf5",
  "Muse Code": "#28b4d7",
  "mini-swe-agent": "#e7ac39",
  "Grok Build": "#e871a0",
};

export function agentColor(agent: string) {
  return Object.hasOwn(colors, agent) ? colors[agent] : "var(--violet)";
}

export type Measurement = (typeof snapshot)[number] & { groups?: string[]; license?: string };

export function results(data: Measurement[]) {
  return data.map(row => ({
    ...row,
    id: [row.agent, row.model, row.effort].join(" · "),
    time: row.seconds / 60,
    cost: row.total / row.trials,
    perAttempt: row.tokens / row.trials,
  })).sort((a, b) => b.score - a.score);
}

export type Result = ReturnType<typeof results>[number];

export function downloadResults(rows: Result[]) {
  const header = [
    "agent", "model", "provider", "effort", "date", "router", "success_pct", "ci95_half_width_pp",
    "pass2_pct", "pass3_pct", "pass4_pct", "pass5_pct", "successes", "trials", "mean_seconds",
    "total_usd", "total_tokens", "cached_input_tokens", "uncached_input_tokens", "output_tokens", "mean_usd", "license", "model_groups",
  ];
  const data = rows.map(r => [
    r.agent, r.model, r.provider, r.effort, r.date, r.router, r.score, r.margin,
    r.pass2, r.pass3, r.pass4, r.pass5, r.successes, r.trials, r.seconds,
    r.total, r.tokens, r.cachedInput, r.uncachedInput, r.output, r.cost, r.license ?? "", r.groups?.join(" | ") ?? "",
  ]);
  // Publisher labels must stay plain text when opened in a spreadsheet.
  const cell = (value: string | number | boolean) => {
    const prefix = typeof value === "string" && /^[=+@-]/.test(value) ? "'" : "";
    return '"' + prefix + String(value).replaceAll('"', '""') + '"';
  };
  const csv = [header, ...data].map(fields => fields.map(cell).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "terminal-bench-4.1.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}
