"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Bot, Cpu, Plus, RefreshCw, Search, Wrench, X } from "lucide-react";
import { useTranslator } from "../ui/locale-provider";
import { normalizeSearch, useResource } from "./shared";
import type { AiTool, AiToolKind } from "../../lib/types";
import { aiToolKindLabels } from "../../lib/types";
import styles from "./ai-stack.module.css";

type CatalogTool = { id: string; name: string; provider?: string };
type Catalog = { models: CatalogTool[]; harnesses: CatalogTool[]; fetchedAt: string | null; live: boolean };

export const MAX_AI_TOOLS = 12;
const kindIcons = { model: Cpu, harness: Bot, other: Wrench } as const;

function toolKind(kind: AiToolKind): AiToolKind {
  return kind === "model" || kind === "harness" ? kind : "other";
}

export function AiStackPicker({ value, onChange, describedBy, disabled = false, label }: {
  value: AiTool[];
  onChange: (tools: AiTool[]) => void;
  describedBy?: string;
  disabled?: boolean;
  label?: string;
}) {
  const t = useTranslator();
  const baseId = useId();
  const [attempt, setAttempt] = useState(0);
  const catalog = useResource<Catalog>("/catalog/ai-tools", attempt);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = `${baseId}-listbox`;
  const optionId = (index: number) => `${baseId}-option-${index}`;
  const full = value.length >= MAX_AI_TOOLS;

  const options = useMemo(() => {
    const needle = normalizeSearch(query);
    const chosen = new Set(value.map((tool) => tool.id));
    const matches = (tool: CatalogTool) => !chosen.has(tool.id) && (!needle || normalizeSearch(`${tool.name} ${tool.provider ?? ""}`).includes(needle));
    const groups = [
      { kind: "model" as const, label: "Models", items: (catalog.data?.models ?? []).filter(matches).slice(0, needle ? 8 : 6) },
      { kind: "harness" as const, label: "Agent harnesses", items: (catalog.data?.harnesses ?? []).filter(matches).slice(0, needle ? 8 : 6) },
    ].filter((group) => group.items.length).map((group) => ({ ...group, start: 0 }));
    let index = 0;
    for (const group of groups) {
      group.start = index;
      index += group.items.length;
    }
    const flat = groups.flatMap((group) => group.items.map((tool) => ({ ...tool, kind: group.kind })));
    const trimmed = query.trim();
    const custom = trimmed && !full && !value.some((tool) => normalizeSearch(tool.name) === normalizeSearch(trimmed)) && !flat.some((tool) => normalizeSearch(tool.name) === normalizeSearch(trimmed))
      ? { id: `custom/${normalizeSearch(trimmed).replace(/\s+/g, "-")}`, name: trimmed, kind: "other" as const }
      : null;
    return { groups, flat, custom };
  }, [catalog.data, query, value, full]);

  function add(tool: { id: string; name: string; kind: AiToolKind }) {
    if (full || value.some((item) => item.id === tool.id)) return;
    onChange([...value, { id: tool.id, name: tool.name, kind: toolKind(tool.kind) }]);
    setQuery("");
    setActive(0);
    input.current?.focus();
  }

  function remove(id: string) {
    onChange(value.filter((tool) => tool.id !== id));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const count = options.flat.length + (options.custom ? 1 : 0);
    const current = count ? Math.min(active, count - 1) : -1;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (count ? (index + 1) % count : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (count ? (index - 1 + count) % count : 0));
    } else if (event.key === "Enter" && open && current >= 0) {
      event.preventDefault();
      add(options.flat[current] ?? options.custom!);
    } else if (event.key === "Escape") {
      setOpen(false);
    } else if (event.key === "Backspace" && !query && value.length) {
      remove(value[value.length - 1].id);
    }
  }

  const total = options.flat.length + (options.custom ? 1 : 0);
  const current = total ? Math.min(active, total - 1) : -1;

  return (
    <div className={styles.picker} data-disabled={disabled || undefined}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
      {value.length > 0 && (
        <ul className={styles.selected} role="list" aria-label={t("Selected models and agents")}>
          {value.map((tool) => {
            const Icon = kindIcons[toolKind(tool.kind)];
            return (
              <li key={tool.id} className={styles.tag} data-kind={toolKind(tool.kind)}>
                <Icon size={13} aria-hidden />
                <bdi>{tool.name}</bdi>
                <button type="button" onClick={() => remove(tool.id)} aria-label={t("Remove {name}", { name: tool.name })} disabled={disabled}>
                  <X size={12} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className={styles.combo}>
        <Search size={15} aria-hidden />
        <input ref={input} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={open && current >= 0 ? optionId(current) : undefined}
          aria-describedby={describedBy}
          aria-label={label ?? t("AI models and agent harnesses")}
          value={query} disabled={disabled || full}
          placeholder={full ? t("Maximum {count} selected", { count: MAX_AI_TOOLS }) : t("Search models and agent harnesses…")}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown} />
        <button type="button" className={styles.refresh} onClick={() => setAttempt((value) => value + 1)} disabled={disabled}
          aria-label={t("Refresh options")} title={t("Refresh options")}>
          <RefreshCw size={13} aria-hidden />
        </button>
      </div>
      {open && (
        <ul id={listId} role="listbox" aria-label={t("Models and agent harnesses")} className={styles.listbox}
          onMouseDown={(event) => event.preventDefault()}>
          {options.groups.map((group) => (
            <li key={group.kind} role="presentation" className={styles.group}>
              <span className={styles.groupLabel}>{t(group.label)}</span>
              <ul role="list">
                {group.items.map((tool, offset) => {
                  const index = group.start + offset;
                  return (
                    <li key={tool.id} id={optionId(index)} role="option" aria-selected={current === index} data-active={current === index || undefined}
                      className={styles.option} onClick={() => add({ ...tool, kind: group.kind })}>
                      {group.kind === "model" ? <Cpu size={14} aria-hidden /> : <Bot size={14} aria-hidden />}
                      <bdi>{tool.name}</bdi>
                      {tool.provider && <small>{tool.provider}</small>}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
          {options.custom && (
            <li id={optionId(options.flat.length)} role="option" aria-selected={current === options.flat.length}
              data-active={current === options.flat.length || undefined} className={`${styles.option} ${styles.custom}`}
              onClick={() => add(options.custom!)}>
              <Plus size={14} aria-hidden />{t("Add “{name}”", { name: options.custom.name })}
            </li>
          )}
          {!options.flat.length && !options.custom && (
            <li role="presentation" className={styles.noMatch}>{t("No tools match this search.")}</li>
          )}
          {!query.trim() && options.flat.length > 0 && (
            <li role="presentation" className={styles.noMatch}>{t("Type to search the full catalog.")}</li>
          )}
        </ul>
      )}
    </div>
  );
}

export function AiStackList({ items, label }: { items?: AiTool[]; label?: string }) {
  const t = useTranslator();
  if (!items?.length) return null;
  return (
    <ul className={styles.display} role="list" aria-label={label}>
      {items.map((tool) => {
        const Icon = kindIcons[toolKind(tool.kind)];
        return (
          <li key={tool.id} data-kind={toolKind(tool.kind)} title={t(aiToolKindLabels[toolKind(tool.kind)])}>
            <Icon size={13} aria-hidden />
            <bdi>{tool.name}</bdi>
          </li>
        );
      })}
    </ul>
  );
}
