"use client";

import { useState } from "react";
import { ChartScatter, TrendingUp } from "lucide-react";
import { useTranslator } from "../../../components/ui/locale-provider";
import { FilterSelect } from "../../../components/ui/select";
import { agentColor, type Result } from "./terminal";
import styles from "./benchmarks.module.css";

function axesFor(rows: Result[]) {
  const costs = rows.map(r => r.cost);
  const minCost = Math.min(...costs);
  const maxCost = Math.max(...costs);
  const log = minCost > 0;
  const start = log ? Math.min(-2, Math.floor(Math.log10(minCost))) : 0;
  const end = Math.max(2, Math.ceil(Math.log10(maxCost || 1)));
  const timeStep = Math.max(60, Math.ceil(Math.max(...rows.map(r => r.time)) / 30) * 10);
  const tokenStep = Math.max(30, Math.ceil(Math.max(...rows.map(r => r.perAttempt)) / 3e6));
  return {
    cost: {
      label: "Cost per attempt", unit: log ? "USD · Log scale" : "USD",
      ticks: log ? Array.from({ length: end - start + 1 }, (_, i) => 10 ** (start + i)) : [0, 0.5, 1].map(n => n * (maxCost || 1)),
      position: (n: number) => log ? Number((100 * (Math.log10(n) - start) / (end - start)).toFixed(3)) : 100 * n / (maxCost || 1),
      format: (n: number) => "$" + n.toFixed(2),
    },
    time: {
      label: "Time per attempt", unit: "Minutes", ticks: [0, 1, 2, 3].map(i => i * timeStep),
      position: (n: number) => 100 * n / (3 * timeStep), format: (n: number) => n.toFixed(1) + " min",
    },
    perAttempt: {
      label: "Tokens per attempt", unit: "Million tokens", ticks: [0, 1, 2, 3].map(i => i * tokenStep),
      position: (n: number) => 100 * n / (3e6 * tokenStep), format: (n: number) => (n / 1e6).toFixed(2) + "M",
    },
  };
}

type Axis = keyof ReturnType<typeof axesFor>;

function Grid({ max }: { max: number }) {
  return [0, 25, 50, 75, 100].map(pos => (
    <span key={pos} className={styles.gridLine} style={{ bottom: pos + "%" }}>
      <span>{pos * max / 100}%</span>
    </span>
  ));
}

function Tradeoffs({ rows, active, select }: { rows: Result[]; active: Result; select: (id: string) => void }) {
  const t = useTranslator();
  const [axis, setAxis] = useState<Axis>("cost");
  const [hover, setHover] = useState<Result>();
  const axes = axesFor(rows);
  const { ticks, position, format } = axes[axis];
  const shown = hover && rows.includes(hover) ? hover : active;
  // Scanning in ascending resource order keeps only improvements at each budget.
  const frontier: Result[] = [];
  for (const row of [...rows].sort((a, b) => a[axis] - b[axis] || b.score - a.score)) {
    if (row.score > (frontier.at(-1)?.score ?? -1)) frontier.push(row);
  }
  return (
    <section className={styles.panel}>
      <h3><ChartScatter size={20} aria-hidden />{t("Success vs. resources")}</h3>
      <p>{t("Dots are colored by agent. The line shows the best success rate within each budget. Select a dot to inspect a setup.")}</p>
      <FilterSelect label={t("Horizontal axis")} variant="field" value={axis} onChange={v => setAxis(v as Axis)}
        options={Object.entries(axes).map(([key, v]) => [key, t(v.label) + " · " + t(v.unit)])} />
      <div className={styles.plot} dir="ltr" aria-hidden onMouseLeave={() => setHover(undefined)}>
        <Grid max={100} />
        {ticks.map(n => <span key={n} className={styles.tick} style={{ left: position(axis === "perAttempt" ? n * 1e6 : n) + "%" }}>{Number(n.toPrecision(3))}</span>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <path className={styles.frontier} d={frontier.map((r, i) =>
            (i ? "H" + position(r[axis]) + "V" : "M" + position(r[axis]) + " ") + (100 - r.score)
          ).join("") + "H100"} />
        </svg>
        {rows.map(row => (
          <span key={row.id} className={styles.dot} data-active={row === shown || undefined}
            style={{ left: position(row[axis]) + "%", bottom: row.score + "%", backgroundColor: agentColor(row.agent) }}
            onMouseEnter={() => setHover(row)} onClick={() => select(row.id)} />
        ))}
      </div>
      <div className={styles.readout}>
        <bdi><span className={styles.swatch} style={{ backgroundColor: agentColor(shown.agent) }} />{shown.id}</bdi><strong dir="ltr">{shown.score.toFixed(2)}% · {format(shown[axis])}</strong>
      </div>
    </section>
  );
}

function Attempts({ rows, active, select }: { rows: Result[]; active: Result; select: (id: string) => void }) {
  const t = useTranslator();
  const scores = [active.score, active.pass2, active.pass3, active.pass4, active.pass5];
  const points = scores.map((n, i) => (i * 25) + "," + (100 - n)).join(" ");
  return (
    <section className={styles.panel}>
      <h3><TrendingUp size={20} aria-hidden />{t("Success by attempt limit")}</h3>
      <p>{t("Pass@k estimates the share of tasks solved at least once in up to k attempts.")}</p>
      <FilterSelect label={t("Inspect setup")} variant="field" value={active.id} onChange={select}
        options={rows.map(row => [row.id, row.id])} />
      <div className={styles.plot + " " + styles.curve} dir="ltr" role="img"
        aria-label={active.id + " · " + scores.map((n, i) => "Pass@" + (i + 1) + " " + n + "%").join(", ")}>
        <Grid max={100} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <polygon points={`0,100 ${points} 100,100`} />
          <polyline points={points} />
        </svg>
        {scores.map((n, i) => (
          <span key={i} style={{ left: i * 25 + "%" }} className={styles.point}>
            <strong style={{ bottom: n + "%" }}>{n.toFixed(1)}%</strong>
            <span className={styles.tick}>@{i + 1}</span>
          </span>
        ))}
      </div>
      <div className={styles.readout} aria-live="polite">
        <bdi>{active.id}</bdi>
        <strong>{t("+{points} percentage points", { points: (active.pass5 - active.score).toFixed(2) })}</strong>
      </div>
    </section>
  );
}

export function AnalysisCharts({ rows }: { rows: Result[] }) {
  const [id, select] = useState("");
  const active = rows.find(row => row.id === id) ?? rows[0];
  return (
    <div className={styles.analysis}>
      <Tradeoffs rows={rows} active={active} select={select} />
      <Attempts rows={rows} active={active} select={select} />
    </div>
  );
}
