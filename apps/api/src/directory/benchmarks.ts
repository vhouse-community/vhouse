import { z } from "zod";

const label = z.string().trim().min(1).max(160);
const display = z.object({ label });
const percent = z.number().min(0).max(100);
const probability = z.number().min(0).max(1);
const count = z.number().int().nonnegative();
const terminalBoard = z.object({
  leaderboard: z.object({ title: z.literal("Terminal-Bench 4.1") }),
  rows: z.array(z.object({
    metadata: z.object({
      agent_display: display, model_display: display, model_org: display, date: z.iso.date(),
      reasoning_effort: label, is_router: z.boolean().optional(),
    }),
    metrics: z.object({
      accuracy: percent, accuracy_ci95_half_width: percent, n_trials: count.positive(), successes: count,
      pass_at_2: probability, pass_at_3: probability, pass_at_4: probability, pass_at_5: probability,
      avg_trial_duration_sec: z.number().nonnegative(), total_cost_usd: z.number().nonnegative(),
      total_tokens: count, cached_input_tokens: count, uncached_input_tokens: count, output_tokens: count,
    }),
  })).min(1),
});

export function parseTerminalBench(html: string) {
  // Decode the public leaderboard payload as JSON, never execute publisher scripts.
  const chunks: string[] = [];
  for (const [, payload] of html.matchAll(/self\.__next_f\.push\((\[1,"(?:[^"\\]|\\.)*"\])\)/g)) {
    chunks.push(JSON.parse(payload)[1]);
  }
  const line = chunks.join("").split("\n").find(value => value.includes('"leaderboard":{') && value.includes('"rows":['));
  if (!line) throw new Error("Missing Terminal-Bench leaderboard.");
  const board = terminalBoard.parse(JSON.parse(line.slice(line.indexOf(":") + 1)));
  const pct = (value: number) => Math.round(value * 10000) / 100;
  return board.rows.map(({ metadata: d, metrics: m }) => {
    if (Math.abs(m.accuracy - m.successes * 100 / m.n_trials) > 0.01) throw new Error("Inconsistent trial counts.");
    return {
      agent: d.agent_display.label.replace(/^mini-swe-agent$/i, "mini-swe-agent"), model: d.model_display.label,
      provider: d.model_org.label, effort: d.reasoning_effort, date: d.date, router: d.is_router ?? false,
      score: m.accuracy, margin: m.accuracy_ci95_half_width, pass2: pct(m.pass_at_2), pass3: pct(m.pass_at_3),
      pass4: pct(m.pass_at_4), pass5: pct(m.pass_at_5), successes: m.successes, trials: m.n_trials,
      seconds: m.avg_trial_duration_sec, total: m.total_cost_usd, tokens: m.total_tokens,
      cachedInput: m.cached_input_tokens, uncachedInput: m.uncached_input_tokens, output: m.output_tokens,
    };
  });
}

export function parseCCBench(html: string, text: (html: string) => string) {
  const table = Array.from(html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi), match => match[1])
    .find(value => /Success Rate/i.test(value) && /Agent/i.test(value));
  const body = table && /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(table)?.[1];
  if (!body) throw new Error("Missing CCBench results table.");
  return Array.from(body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi), ([, row]) => {
    const cells = Array.from(row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), cell => text(cell[1]));
    const pair = cells.at(-2)?.split(/\s+w\/\s+/i);
    const match = /^(\d+(?:\.\d+)?)\s*%$/.exec(cells.at(-1) ?? "");
    if (!match || pair?.length !== 2) throw new Error("Unexpected CCBench result.");
    const model = label.parse(pair[1]).replace(/^GPT /, "GPT-").replace(/-codex/i, "-Codex").replace(/-mini$/i, "-Mini");
    return { agent: label.parse(pair[0]), model, score: percent.parse(Number(match[1])) };
  });
}
