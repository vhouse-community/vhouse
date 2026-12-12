"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Bot, Cpu, Plus, RefreshCw, Search, Wrench, X } from "lucide-react";
import { useTranslator } from "../ui/locale-provider";
import { normalizeSearch, useResource } from "./shared";
import type { AiTool, AiToolKind, ProjectAiTool } from "../../lib/types";
import { aiToolKindLabels } from "../../lib/types";
import { RiClaudeFill, RiCopilotFill, RiDeepseekFill, RiGeminiFill, RiGrokAiFill, RiMetaFill, RiOpenaiFill, RiPerplexityFill, RiQwenAiFill, RiZhipuAiFill } from "react-icons/ri";
import { SiMistralai, SiMoonshotai } from "react-icons/si";
import styles from "./ai-stack.module.css";

type CatalogTool = { id: string; name: string; provider?: string };
type Catalog = { models: CatalogTool[]; harnesses: CatalogTool[]; fetchedAt: string | null; live: boolean };

export const MAX_AI_TOOLS = 12;
const kindIcons = { model: Cpu, harness: Bot, other: Wrench } as const;

function toolKind(kind: AiToolKind): AiToolKind {
  return kind === "model" || kind === "harness" ? kind : "other";
}

const brands = [
  [/claude|anthropic/i, RiClaudeFill, "Claude Anthropic"],
  [/deepseek/i, RiDeepseekFill, "DeepSeek"],
  [/gemini|google/i, RiGeminiFill, "Gemini Google"],
  [/copilot/i, RiCopilotFill, "Copilot"],
  [/gpt|openai|codex/i, RiOpenaiFill, "ChatGPT OpenAI"],
  [/qwen|alibaba/i, RiQwenAiFill, "Qwen Alibaba"],
  [/grok|xai/i, RiGrokAiFill, "Grok xAI"],
  [/llama|^meta\//i, RiMetaFill, "Llama Meta Meta-Llama"],
  [/zhipu|\bglm/i, RiZhipuAiFill, "GLM Zhipu AI ZhipuAI Z.ai"],
  [/moonshot|\bkimi/i, SiMoonshotai, "Kimi Moonshot AI MoonshotAI"],
  [/mistral|mixtral/i, SiMistralai, "Mistral AI MistralAI Mixtral"],
  [/perplexity|sonar/i, RiPerplexityFill, "Perplexity"],
] as const;

function brand(tool: CatalogTool) {
  // Providers can also host models from other families.
  const prefix = tool.id.split("/", 1)[0];
  return brands.find(([pattern]) => pattern.test(`${prefix}/`))
    ?? brands.find(([pattern]) => pattern.test(`${tool.id} ${tool.name} ${tool.provider ?? ""}`));
}

function ToolIcon({ tool, kind }: { tool: CatalogTool; kind: AiToolKind }) {
  const Icon = brand(tool)?.[1] ?? kindIcons[toolKind(kind)];
  return <Icon size={17} aria-hidden />;
}

function useCatalog() {
  const [attempt, setAttempt] = useState(0);
  const { data } = useResource<Catalog>("/catalog/ai-tools", attempt);
  return { data, refresh: () => setAttempt((n) => n + 1) };
}

type PickerProps = {
  value: AiTool[];
  onChange: (tools: AiTool[]) => void;
  describedBy?: string;
  disabled?: boolean;
  label?: string;
};

export function AiStackPicker(props: PickerProps) {
  const catalog = useCatalog();
  return <Picker {...props} catalog={catalog} />;
}

function Picker({ value, onChange, describedBy, disabled = false, label, catalog, main = false, limit = MAX_AI_TOOLS, exclude }: PickerProps & {
  catalog: ReturnType<typeof useCatalog>;
  main?: boolean;
  limit?: number;
  exclude?: string;
}) {
  const t = useTranslator();
  const baseId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = `${baseId}-listbox`;
  const optionId = (index: number) => `${baseId}-option-${index}`;
  const full = value.length >= limit;

  const expanded = open && !full && !disabled;

  const options = useMemo(() => {
    const needle = normalizeSearch(query);
    const chosen = new Set(value.map((tool) => tool.id));
    const matches = (tool: CatalogTool) => tool.id !== exclude && !chosen.has(tool.id) && (!needle || normalizeSearch(`${tool.id} ${tool.name} ${tool.provider ?? ""} ${brand(tool)?.[2] ?? ""}`).includes(needle));
    const groups = [
      { kind: "model" as const, label: "Models", items: (catalog.data?.models ?? []).filter(matches).slice(0, needle ? undefined : 6) },
      { kind: "harness" as const, label: "Agent harnesses", items: (main ? [] : catalog.data?.harnesses ?? []).filter(matches).slice(0, needle ? undefined : 6) },
    ].filter((group) => group.items.length).map((group) => ({ ...group, start: 0 }));
    let index = 0;
    for (const group of groups) {
      group.start = index;
      index += group.items.length;
    }
    const flat = groups.flatMap((group) => group.items.map((tool) => ({ ...tool, kind: group.kind })));
    const trimmed = query.trim();
    const customId = `custom/${normalizeSearch(trimmed).replace(/\s+/g, "-")}`;
    const custom = trimmed && customId !== exclude && !chosen.has(customId) && !full && !value.some((tool) => normalizeSearch(tool.name) === normalizeSearch(trimmed)) && !flat.some((tool) => normalizeSearch(tool.name) === normalizeSearch(trimmed))
      ? { id: customId, name: trimmed, kind: main ? "model" as const : "other" as const }
      : null;
    return { groups, flat, custom };
  }, [catalog.data, query, value, full, main, exclude]);

  function add(tool: { id: string; name: string; kind: AiToolKind }) {
    if (disabled || full || value.some((item) => item.id === tool.id)) return;
    onChange([...value, { id: tool.id, name: tool.name, kind: toolKind(tool.kind) }]);
    setQuery("");
    setActive(0);
    input.current?.focus();
    if (main) setOpen(false);
  }

  function remove(id: string) {
    onChange(value.filter((tool) => tool.id !== id));
  }

  const count = options.flat.length + (options.custom ? 1 : 0);
  const current = count ? Math.min(active, count - 1) : -1;

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (disabled || event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive(open && count ? (current + 1) % count : 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActive(count ? (current - 1 + count) % count : 0);
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (current >= 0) add(options.flat[current] ?? options.custom!);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  useEffect(() => {
    const id = input.current?.getAttribute("aria-activedescendant");
    if (id) document.getElementById(id)?.scrollIntoView({ block: "nearest" });
  }, [expanded, current, query]);

  return (
    <div className={styles.picker} data-disabled={disabled || undefined}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
      {value.length > 0 && (
        <ul className={styles.selected} role="list" aria-label={t("Selected models and agents")}>
          {value.map((tool) => {
            return (
              <li key={tool.id} className={styles.tag} data-kind={toolKind(tool.kind)}>
                <ToolIcon tool={tool} kind={tool.kind} />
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
        <input ref={input} role="combobox" aria-expanded={expanded} aria-controls={expanded ? listId : undefined} aria-autocomplete="list"
          aria-activedescendant={expanded && current >= 0 ? optionId(current) : undefined}
          aria-describedby={describedBy}
          aria-label={label ?? t("AI models and agent harnesses")}
          maxLength={80} value={query} disabled={disabled || full}
          placeholder={full ? t("Maximum {count} selected", { count: MAX_AI_TOOLS }) : main ? t("Search models…") : t("Search models and agent harnesses…")}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }}
          onClick={() => setOpen(true)} onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown} />
        <button type="button" className={styles.refresh} onClick={catalog.refresh} disabled={disabled}
          aria-label={t("Refresh options")} title={t("Refresh options")}>
          <RefreshCw size={13} aria-hidden />
        </button>
      </div>
      {expanded && (
        <ul id={listId} role="listbox" aria-label={main ? t("Most-used model") : t("Models and agent harnesses")} className={`dropdown-panel ${styles.listbox}`}
          onMouseDown={(event) => event.preventDefault()}>
          {options.groups.map((group) => (
            <li key={group.kind} role="presentation" className={styles.group}>
              <span className={styles.groupLabel}>{t(group.label)}</span>
              <ul role="presentation">
                {group.items.map((tool, offset) => {
                  const index = group.start + offset;
                  return (
                    <li key={tool.id} id={optionId(index)} role="option" aria-selected={current === index} data-active={current === index || undefined}
                      className={styles.option} onClick={() => add({ ...tool, kind: group.kind })}>
                      <ToolIcon tool={tool} kind={group.kind} />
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
        return (
          <li key={tool.id} data-kind={toolKind(tool.kind)} title={t(aiToolKindLabels[toolKind(tool.kind)])}>
            <ToolIcon tool={tool} kind={tool.kind} />
            <bdi>{tool.name}</bdi>
          </li>
        );
      })}
    </ul>
  );
}

function splitSetup(value: ProjectAiTool[]) {
  const primary = value.find((item): item is AiTool => item.kind === "model" && !!item.primary);
  const others = value.filter((item): item is AiTool => item.kind !== "skill" && item !== primary);
  const skills = value.filter((item) => item.kind === "skill");
  return { primary, others, skills };
}

export function ProjectSetupEditor({ value, onChange, disabled }: {
  value: ProjectAiTool[];
  onChange: (items: ProjectAiTool[]) => void;
  disabled: boolean;
}) {
  const t = useTranslator();
  const catalog = useCatalog();
  const { primary, others, skills } = splitSetup(value);
  const available = MAX_AI_TOOLS - value.length;
  const remove = (id: string) => onChange(value.filter((item) => item.id !== id));

  return <>
    <div className={styles.field}>
      <strong>{t("Most-used model")}</strong>
      {primary && <div className={styles.main}>
        <ToolIcon tool={primary} kind="model" /><bdi>{primary.name}</bdi>
        <button type="button" disabled={disabled} onClick={() => remove(primary.id)}>{t("Clear model")}</button>
      </div>}
      <Picker main catalog={catalog} value={[]} label={t("Most-used model")} disabled={disabled}
        limit={available + Number(!!primary)}
        onChange={([model]) => onChange([{ ...model, primary: true }, ...others.filter((item) => item.id !== model.id), ...skills])} />
    </div>
    <div className={styles.field}>
      <strong>{t("Other models and agent harnesses")}</strong>
      <Picker catalog={catalog} value={others} exclude={primary?.id} limit={others.length + available}
        label={t("Other models and agent harnesses")} disabled={disabled}
        onChange={(tools) => onChange([...(primary ? [primary] : []), ...tools, ...skills])} />
    </div>
    <div className={styles.field}>
      <strong>{t("Agent skills")}</strong>
      {skills.map((skill) => (
        <div className={styles.skill} key={skill.id}>
          <div className={styles.row}>
            <label>{t("Skill name")}
              <input disabled={disabled} dir="auto" required pattern=".*\S.*" maxLength={80} value={skill.name}
                onChange={(event) => onChange(value.map((item) => item === skill ? { ...skill, name: event.target.value } : item))} />
            </label>
            <button type="button" disabled={disabled} aria-label={t("Remove skill")} onClick={() => remove(skill.id)}><X size={17} aria-hidden /></button>
          </div>
          <label>{t("How did you use this skill?")}
            <textarea disabled={disabled} dir="auto" rows={2} maxLength={600} value={skill.notes ?? ""}
              placeholder={t("For example, review pull requests for accessibility issues.")}
              onChange={(event) => onChange(value.map((item) => item === skill ? { ...skill, notes: event.target.value } : item))} />
          </label>
        </div>
      ))}
      <button type="button" className={styles.add} disabled={disabled || !available}
        onClick={() => onChange([...value, { id: `skill/${crypto.getRandomValues(new Uint32Array(3)).join("-")}`, name: "", kind: "skill" }])}>
        <Plus size={16} aria-hidden />{t("Add skill")}
      </button>
    </div>
  </>;
}

export function ProjectSetup({ value }: { value: ProjectAiTool[] }) {
  const t = useTranslator();
  const { primary, others, skills } = splitSetup(value);
  return <>
    {primary && <div className={styles.field}>
      <small>{t("Most-used model")}</small>
      <strong className={styles.main}><ToolIcon tool={primary} kind="model" /><bdi>{primary.name}</bdi></strong>
    </div>}
    <AiStackList items={others} label={t("Models and agent harnesses")} />
    {!!skills.length && <div className={styles.field}>
      <h3>{t("Agent skills")}</h3>
      {skills.map((skill) => <div key={skill.id} className={styles.skill}>
        <strong><bdi>{skill.name}</bdi></strong>
        {skill.notes && <p dir="auto">{skill.notes}</p>}
      </div>)}
    </div>}
  </>;
}
