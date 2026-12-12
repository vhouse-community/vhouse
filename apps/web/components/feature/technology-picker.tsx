"use client";

import { ChevronDown, Plus, Search, X } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { TechIcon, techSearchKey, technologies } from "./tech-icon";
import styles from "./project-editor.module.css";

const limit = 8;

export function TechnologyPicker({ value, onChange, disabled }: {
  value: string[];
  onChange: (value: string[]) => void;
  disabled: boolean;
}) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const needle = techSearchKey(query);
  const selected = new Set(value.map(techSearchKey));
  const full = value.length >= limit;
  const matches = technologies.filter(([name, , aliases]) => techSearchKey(`${name} ${aliases}`).includes(needle));
  const options: { name: string; custom: boolean }[] = matches.filter(([name]) => !selected.has(techSearchKey(name)))
    .map(([name]) => ({ name, custom: false }));
  if (needle && !matches.length && !selected.has(needle)) options.push({ name: query.trim(), custom: true });
  const expanded = open && !full && !disabled;
  const activeOption = expanded ? options[active] : undefined;

  function add(name: string) {
    if (full || disabled) return;
    onChange([...value, name]);
    setQuery("");
    setActive(-1);
    input.current?.focus();
    setOpen(false);
  }

  function moveTo(index: number) {
    setActive(index);
    requestAnimationFrame(() => {
      const option = list.current?.children[index] as HTMLElement | undefined;
      if (option && list.current) {
        const { top, bottom } = option.getBoundingClientRect();
        const bounds = list.current.getBoundingClientRect();
        if (top < bounds.top) list.current.scrollTop -= bounds.top - top;
        if (bottom > bounds.bottom) list.current.scrollTop += bottom - bounds.bottom;
      }
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    } else if (event.key === "Enter" && expanded) {
      event.preventDefault();
      const option = activeOption ?? options[0];
      if (option) add(option.name);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (options.length) {
        const next = event.key === "ArrowDown" ? active + 1 : active < 0 ? options.length - 1 : active - 1;
        moveTo((next + options.length) % options.length);
      }
    }
  }

  return (
    <div className={styles.techPicker} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setActive(-1); }
    }}>
      <div className={styles.techSearch}>
        <Search size={17} aria-hidden />
        <input ref={input} role="combobox" aria-label={t("Search technologies")} aria-expanded={expanded}
          aria-controls={expanded ? `${id}-options` : undefined} aria-autocomplete="list"
          aria-activedescendant={activeOption ? `${id}-${active}` : undefined} aria-describedby={`${id}-count`}
          autoComplete="off" maxLength={32} placeholder={t("Search frameworks, libraries, and tools")}
          value={query} readOnly={full} disabled={disabled} dir="auto" onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)} onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(-1); if (list.current) list.current.scrollTop = 0; }}
          onKeyDown={full ? undefined : onKeyDown} />
        <ChevronDown size={16} aria-hidden />
      </div>
      {expanded && <div className={`dropdown-panel ${styles.techMenu}`}>
        <ul ref={list} id={`${id}-options`} role="listbox" aria-label={t("Technologies")}>
          {options.map(({ name, custom }, index) => (
            <li key={name} id={`${id}-${index}`} role="option" aria-selected={active === index}
              onMouseDown={(event) => event.preventDefault()} onClick={() => add(name)}>
              {custom ? <Plus size={16} aria-hidden /> : <TechIcon name={name} size={17} />}
              {custom ? t("Add “{name}”", { name }) : <bdi>{name}</bdi>}
            </li>
          ))}
        </ul>
        {!options.length && <div role="status">{t("No more technologies match.")}</div>}
      </div>}
      {value.length > 0 && <ul className={styles.techSelected} aria-label={t("Technologies used")}>
        {value.map((name) => <li key={name}><TechIcon name={name} /><bdi>{name}</bdi>
          <button type="button" disabled={disabled} aria-label={t("Remove {name}", { name })}
            onClick={() => { onChange(value.filter((item) => item !== name)); input.current?.focus(); setOpen(false); }}><X size={15} aria-hidden /></button>
        </li>)}
      </ul>}
      <small id={`${id}-count`} role="status">{t("{count} of {limit}", { count: formatNumber(value.length), limit: formatNumber(limit) })}</small>
    </div>
  );
}
