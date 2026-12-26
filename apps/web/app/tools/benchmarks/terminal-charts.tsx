"use client";

import { useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUp, Timer, Target, Coins, ChevronDown, Download, Search } from "lucide-react";
import { ModelGroups } from "../../../components/ai-directory/model-groups";
import { Logo } from "../../../components/ai-directory/logo";
import { useTranslator } from "../../../components/ui/locale-provider";
import { FilterSelect } from "../../../components/ui/select";
import { agentColor, downloadResults, results, type Measurement, type Result } from "./terminal";
import { AnalysisCharts } from "./analysis-charts";
import styles from "./benchmarks.module.css";

const metrics = [
  { key: "score", label: "Success rate", hint: "Tasks solved (%) · Higher is better", icon: Target, format: (n: number) => n.toFixed(1) + "%" },
  { key: "time", label: "Time per attempt", hint: "Average minutes · Lower is better", icon: Timer, format: (n: number) => n.toFixed(1) },
  { key: "cost", label: "Cost per attempt", hint: "Average USD · Lower is better", icon: Coins, format: (n: number) => "$" + n.toFixed(2) },
] as const;

const columns = [
  ...metrics,
  { key: "pass5", label: "Pass@5", format: (n: number) => n.toFixed(1) + "%" },
  { key: "tokens", label: "Total tokens", format: (n: number) => (n / 1e9).toFixed(2) + "B" },
] as const;
type Metric = (typeof columns)[number]["key"];

function descending(key: Metric) {
  return key === "score" || key === "pass5";
}

function ranked(rows: Result[], key: Metric) {
  return [...rows].sort((a, b) => descending(key) ? b[key] - a[key] : a[key] - b[key]);
}

export function TerminalCharts({ data }: { data: Measurement[] }) {
  const terminal = results(data);
  const agents = [...new Set(terminal.map(row => row.agent))];
  const leaders = agents.slice(0, 7).map(agent => terminal.find(row => row.agent === agent)!);
  const fastest = ranked(leaders, "time")[0];
  const cheapest = ranked(leaders, "cost")[0];
  const t = useTranslator();
  const [highlight, setHighlight] = useState("");
  return (
    <div className={styles.terminal}>
      <div className={styles.overview}>
        <span>{t(agents.length > 7 ? "Highest-scoring setups for the top seven agents" : "Highest-scoring setup for each agent")}</span>
        <a href="#models">{t("Explore all models")}<ArrowDown size={16} aria-hidden /></a>
      </div>
      <div className={styles.charts} onMouseLeave={() => setHighlight("")}>
        {metrics.map(({ key, label, hint, icon: Icon, format }) => {
          const rows = ranked(leaders, key);
          const ceiling = Math.max(key === "cost" ? 12 : 100, ...rows.map(row => row[key]));
          return (
            <section className={styles.chart} key={key}>
              <h2><Icon aria-hidden size={20} />{t(label)}</h2>
              <p>{t(hint)}</p>
              <ol style={{ "--count": rows.length } as CSSProperties}>
                {rows.map(row => (
                  <li key={row.agent} data-highlight={highlight === row.agent || undefined}
                    onMouseEnter={() => setHighlight(row.agent)}
                    style={{ "--bar": agentColor(row.agent), "--value": row[key] / ceiling * 100 + "%" } as CSSProperties}>
                    <span className={styles.column}><strong dir="ltr">{format(row[key])}</strong></span>
                    <Logo name={row.agent} kind="none" slug="" size="small" />
                    <bdi>{row.agent}</bdi>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
      <p className={styles.insight}>
        <strong>{t("{agent} had the highest observed success rate at {score}%.", {
          agent: leaders[0].agent, score: leaders[0].score.toFixed(1),
        })}</strong>{" "}
        {t("Among the setups above, {fastest} was fastest at {minutes} minutes per attempt and {cheapest} cost the least at ${cost} per attempt.", {
          fastest: fastest.agent, minutes: fastest.time.toFixed(1), cheapest: cheapest.agent, cost: cheapest.cost.toFixed(2),
        })}
      </p>
      <Explorer terminal={terminal} agents={agents} />
    </div>
  );
}

function Explorer({ terminal, agents }: { terminal: Result[]; agents: string[] }) {
  const t = useTranslator();
  const [sort, setSort] = useState<Metric>("score");
  const [query, setQuery] = useState("");
  const [agent, setAgent] = useState("");
  const [effort, setEffort] = useState("");
  const [group, setGroup] = useState("");
  const search = query.trim().toLowerCase();
  const matches = terminal.filter(row =>
    (!agent || row.agent === agent) && (!effort || row.effort === effort) &&
    [row.model, row.provider, row.agent].some(name => name.toLowerCase().includes(search))
  );
  const counts: Record<string, number> = { all: matches.length };
  for (const row of matches) {
    for (const key of row.groups ?? []) counts[key] = (counts[key] ?? 0) + 1;
  }
  const rows = group ? matches.filter(row => row.groups?.includes(group)) : matches;
  const results = ranked(rows, sort);
  const scale = descending(sort) ? 100 : Math.max(1, ...terminal.map(row => row[sort]));
  return (
    <section id="models" className={styles.results}>
      <div className={styles.heading}>
        <div>
          <h2>{t("Agent and model")}</h2>
          <p role="status">{t("{models} models · {count} of {total} setups", {
            models: new Set(rows.map(row => row.model)).size, count: rows.length, total: terminal.length,
          })}</p>
        </div>
        <button type="button" disabled={!rows.length} onClick={() => downloadResults(results)}>
          <Download size={16} aria-hidden />{t("Download CSV")}
        </button>
      </div>
      <div className={styles.filters}>
        <label>
          <Search size={18} aria-hidden />
          <input type="search" value={query} placeholder={t("Search models or providers")} aria-label={t("Search models or providers")}
            onChange={event => setQuery(event.target.value)} />
        </label>
        <FilterSelect label={t("Agent")} value={agent} onChange={setAgent} variant="field"
          options={[["", t("All agents")], ...agents.map(name => [name, name] as const)]} />
        <FilterSelect label={t("Reasoning effort")} value={effort} onChange={setEffort} variant="field"
          options={[["", t("All efforts")], ...[...new Set(terminal.map(row => row.effort))].map(key => [key, key] as const)]} />
        {(query || agent || effort || group) && <button type="button" className={styles.clear}
          onClick={() => { setQuery(""); setAgent(""); setEffort(""); setGroup(""); }}>{t("Clear filters")}</button>}
      </div>
      {terminal.some(row => row.groups?.some(key => key !== "unknown")) && (
        <ModelGroups counts={counts} value={group} onChange={setGroup} />
      )}
      {!rows.length ? <p>{t("No setups match these filters.")}</p> : (
        <>
          <AnalysisCharts rows={rows} />
          <h3>{t("Ranked results")}</h3>
          <p>{t("The ± values show 95% confidence intervals. Expand a row for the full results.")}</p>
          <div className={styles.sort} role="group" aria-label={t("Rank by")}>
            {columns.map(({ key, label }) => {
              const Arrow = descending(key) ? ArrowDown : ArrowUp;
              return <button key={key} type="button" aria-pressed={sort === key} onClick={() => setSort(key)}>
                {t(label)}<Arrow size={14} aria-hidden />
              </button>;
            })}
          </div>
          <ol>
            {results.map(row => (
              <li key={row.id}>
                <details>
                  <summary>
                    <span className={styles.identity}>
                      <Logo name={row.agent} kind="none" slug="" size="small" />
                      <span><strong dir="ltr">{row.model}</strong><bdi>{row.agent} · {row.effort}</bdi></span>
                    </span>
                    {columns.map(({ key, label, format }) => (
                      <span key={key} data-selected={sort === key || undefined} className={styles.metric}>
                        <small>{t(label)}</small>
                        <strong dir="ltr">{format(row[key])}{key === "time" && " min"}{key === "score" && " ± " + row.margin.toFixed(1)}</strong>
                        {key === sort && <span className={styles.comparison} aria-hidden>
                          <span style={{ width: row[key] / scale * 100 + "%", backgroundColor: agentColor(row.agent) }} />
                        </span>}
                      </span>
                    ))}
                    <ChevronDown size={16} aria-hidden />
                  </summary>
                  <Details row={row} />
                </details>
              </li>
            ))}
          </ol>
          <p>{t("Time includes unsuccessful attempts. Cost is the reported total divided by all trials. Your subscription price and local run time may differ.")}</p>
        </>
      )}
    </section>
  );
}

function Details({ row }: { row: Result }) {
  const t = useTranslator();
  const items = [
    [t("Model provider"), row.provider + (row.router ? " · " + t("Router") : "")],
    [t("License"), row.license || t("Unspecified")],
    [t("Date"), row.date],
    [t("Successful trials"), row.successes + " / " + row.trials],
    [t("Mean duration"), row.seconds + " s"],
    [t("Total cost"), "$" + row.total.toFixed(2)],
    [t("Success rate"), row.score.toFixed(2) + "% ± " + row.margin.toFixed(2)],
    ...[row.pass2, row.pass3, row.pass4, row.pass5].map((score, i) => ["Pass@" + (i + 2), score.toFixed(2) + "%"]),
    [t("Total tokens"), row.tokens.toLocaleString("en-US")],
    [t("Cached input tokens"), row.cachedInput.toLocaleString("en-US")],
    [t("Uncached input tokens"), row.uncachedInput.toLocaleString("en-US")],
    [t("Output tokens"), row.output.toLocaleString("en-US")],
    [t("Tokens per attempt"), Math.round(row.perAttempt).toLocaleString("en-US")],
  ];
  return (
    <dl>
      {items.map(([key, value]) => <div key={key}><dt>{key}</dt><dd dir="ltr">{value}</dd></div>)}
    </dl>
  );
}
