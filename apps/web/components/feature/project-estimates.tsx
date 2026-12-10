"use client";

import { CalendarDays, ChevronDown, CircleDollarSign, Plus, UsersRound, X } from "lucide-react";
import { useId, useMemo, useRef } from "react";
import type { Project, ProjectEstimate } from "../../lib/types";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { FilterSelect } from "../ui/select";
import styles from "./project-estimates.module.css";

type EstimateDraft = Omit<ProjectEstimate, "users" | "revenue"> & { id: number; users: string; revenue: string };

export function estimateDrafts(estimates: ProjectEstimate[] = []): EstimateDraft[] {
  return estimates.map(({ users, revenue, ...estimate }, id) => ({
    ...estimate, id, users: users === null ? "" : String(users), revenue: revenue === null ? "" : String(revenue),
  }));
}

export const estimateCurrencies = [["USD", "USD"], ["IRR", "IRR"], ["EUR", "EUR"]] as const;

export function EstimateFields({ value, onChange, disabled }: {
  value: EstimateDraft[];
  onChange: (estimates: EstimateDraft[]) => void;
  disabled: boolean;
}) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const nextId = useRef(value.length);
  const lastMonth = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  function update(id: number, fields: Partial<EstimateDraft>) {
    onChange(value.map((estimate) => estimate.id === id ? { ...estimate, ...fields } : estimate));
  }

  function addMonth() {
    const month = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Tehran" }).formatToParts();
    const current = `${month.find(({ type }) => type === "year")?.value}-${month.find(({ type }) => type === "month")?.value}`;
    onChange([...value, { id: nextId.current++, month: value.some(({ month }) => month === current) ? "" : current,
      users: "", revenue: "", currency: value.at(-1)?.currency ?? "USD" }]);
    requestAnimationFrame(() => lastMonth.current?.focus());
  }

  return (
    <div className={styles.editor}>
      <p>{t("Optional estimates are public and reported by you.")}</p>
      {value.map(({ id, month, users, revenue, currency }, index) => (
        <div key={id} className={styles.editorMonth} role="group" aria-label={t("Estimate {index}", { index: formatNumber(index + 1) })}>
          <div className={styles.monthHeader}>
            <label>{t("Month")}
              <input ref={index === value.length - 1 ? lastMonth : undefined} type="month" dir="ltr" required
                min="1000-01" max="9999-12" value={month} onChange={(event) => update(id, { month: event.target.value })} />
            </label>
            <button type="button" className={styles.removeMonth} aria-label={t("Remove month {index}", { index: formatNumber(index + 1) })}
              onClick={() => { onChange(value.filter((estimate) => estimate.id !== id)); requestAnimationFrame(() => addButton.current?.focus()); }}>
              <X size={17} aria-hidden />
            </button>
          </div>
          <div className={styles.monthInputs}>
            <label>{t("Estimated users")}<input type="number" min="0" max="2000000000" step="1" inputMode="numeric"
              value={users} onChange={(event) => update(id, { users: event.target.value })} /></label>
            <label>{t("Estimated revenue")}<input type="number" min="0" max="2000000000" step="1" inputMode="numeric"
              value={revenue} onChange={(event) => update(id, { revenue: event.target.value })} /></label>
            <label>{t("Currency")}<FilterSelect label={t("Currency")} variant="field" value={currency} disabled={disabled}
              onChange={(value) => update(id, { currency: value as ProjectEstimate["currency"] })} options={estimateCurrencies} /></label>
          </div>
        </div>
      ))}
      <button className="button" ref={addButton} type="button" onClick={addMonth} disabled={disabled || value.length >= 24}>
        <Plus size={17} aria-hidden />{t("Add month")}
      </button>
    </div>
  );
}

export function hasProjectEstimates(project: Project) {
  return Boolean(project.monthlyEstimates?.length || project.monthlyRevenue != null);
}

export function ProjectEstimates({ project, compact = false }: { project: Project; compact?: boolean }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const locale = useLocale();
  const titleId = useId();
  const monthFormat = useMemo(() => new Intl.DateTimeFormat(locale, {
    year: "numeric", month: "short", timeZone: "UTC", calendar: "gregory",
  }), [locale]);
  const reports = project.monthlyEstimates ?? [];
  const month = reports[0]?.month;
  const users = reports[0]?.users;
  const revenue = reports.length ? reports[0].revenue : project.monthlyRevenue;
  const currency = reports.length ? reports[0].currency : project.revenueCurrency ?? "USD";
  if (!hasProjectEstimates(project)) return null;

  function displayMonth(value: string) {
    return <time dateTime={value}>{monthFormat.format(new Date(`${value}-01T00:00:00Z`))}</time>;
  }

  return (
    <section className={styles.estimates} data-compact={compact || undefined}
      aria-labelledby={compact ? undefined : titleId} aria-label={compact ? t("Monthly estimates") : undefined}>
      {!compact && <header className={styles.header}>
        <h2 id={titleId}>{t("Monthly estimates")}</h2>
        {month && <span className={styles.month}><CalendarDays size={14} aria-hidden />{displayMonth(month)}</span>}
      </header>}
      {compact && month && <div className={styles.month}><CalendarDays size={14} aria-hidden />{displayMonth(month)}</div>}
      <dl className={styles.figures}>
        {revenue != null && <div data-metric="revenue">
          <dt><CircleDollarSign size={16} aria-hidden />{t("Estimated revenue")}</dt>
          <dd><bdi>{formatNumber(revenue)} <small>{currency}</small></bdi></dd>
        </div>}
        {users != null && <div data-metric="users">
          <dt><UsersRound size={16} aria-hidden />{t("Estimated users")}</dt>
          <dd><bdi>{formatNumber(users)}</bdi></dd>
        </div>}
      </dl>
      {!compact && <p className={styles.source}>{t("Reported by the maker")}</p>}
      {!compact && reports.length > 1 && <details className={styles.history}>
        <summary>{t("Monthly history")}<ChevronDown size={17} aria-hidden /></summary>
        <table>
          <thead><tr><th scope="col">{t("Month")}</th><th scope="col">{t("Estimated revenue")}</th><th scope="col">{t("Estimated users")}</th></tr></thead>
          <tbody>{reports.map(({ month, users, revenue, currency }) => <tr key={month}>
            <th scope="row">{displayMonth(month)}</th>
            <td>{revenue == null ? "—" : <bdi>{formatNumber(revenue)} {currency}</bdi>}</td>
            <td>{users == null ? "—" : <bdi>{formatNumber(users)}</bdi>}</td>
          </tr>)}</tbody>
        </table>
      </details>}
    </section>
  );
}
