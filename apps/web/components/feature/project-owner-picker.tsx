"use client";

import { Plus, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { Maker } from "../../lib/types";
import { useTranslator } from "../ui/locale-provider";
import { LoadError, MakerAvatar, normalizeSearch, useResource } from "./shared";
import styles from "./project-editor.module.css";

export function ProjectOwnerPicker({ primaryHandle, selected, onChange, disabled }: {
  primaryHandle: string;
  selected: Maker[];
  onChange: (makers: Maker[]) => void;
  disabled: boolean;
}) {
  const t = useTranslator();
  const hint = useId();
  const input = useRef<HTMLInputElement>(null);
  const firstResult = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useResource<Maker[]>("/makers", attempt);
  const search = normalizeSearch(query).replace(/^@/, "").trim();
  const excluded = new Set([primaryHandle, ...selected.map(({ handle }) => handle)]);
  const relevance = ({ handle }: Maker) => Number(handle === search) + Number(handle.startsWith(search));
  const results = search ? (data ?? [])
    .filter(({ handle, name }) => !excluded.has(handle) && (handle.includes(search) || normalizeSearch(name).includes(search)))
    .sort((a, b) => relevance(b) - relevance(a))
    .slice(0, 6) : [];

  function add(maker: Maker) {
    onChange([...selected, maker]);
    setQuery("");
    input.current?.focus();
  }

  function remove(handle: string) {
    onChange(selected.filter((maker) => maker.handle !== handle));
    input.current?.focus();
  }

  return (
    <>
      <label>{t("Search by username")}
        <input ref={input} type="search" dir="auto" autoComplete="off" spellCheck={false} autoCapitalize="none"
          value={query} onChange={(event) => setQuery(event.target.value)} aria-describedby={hint} disabled={disabled}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "ArrowDown")) return;
            event.preventDefault();
            firstResult.current?.focus();
          }} />
        <small id={hint}>{t("Select an account to add a co-owner. Co-owners can edit the project and publish updates.")}</small>
      </label>
      {search && (error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load builders.")}</LoadError>
        : !data || !results.length ? <small role="status">{t(data ? "No matching accounts to add." : "Loading results…")}</small>
        : <ul className={styles.ownerResults} aria-label={t("Matching accounts")}>
          {results.map((maker, index) => <li key={maker.handle}>
            <button type="button" className={styles.ownerResult} ref={index === 0 ? firstResult : undefined}
              onClick={() => add(maker)} disabled={disabled}>
              <MakerAvatar maker={maker} className={styles.ownerAvatar} />
              <span className={styles.ownerIdentity}><bdi>{maker.name}</bdi><small dir="ltr">@{maker.handle}</small></span>
              <span className={styles.ownerAdd}><Plus size={16} aria-hidden />{t("Add co-owner")}</span>
            </button>
          </li>)}
        </ul>)}
      {selected.length > 0 && <ul className={styles.selectedOwners} aria-label={t("Selected co-owners")}>
        {selected.map((maker) => <li key={maker.handle}>
          <MakerAvatar maker={maker} className={styles.ownerAvatar} />
          <span className={styles.ownerIdentity}><bdi>{maker.name}</bdi><small dir="ltr">@{maker.handle}</small></span>
          <button type="button" className={styles.ownerRemove} disabled={disabled}
            aria-label={t("Remove co-owner {name}", { name: maker.name })} onClick={() => remove(maker.handle)}>
            <X size={16} aria-hidden />
          </button>
        </li>)}
      </ul>}
    </>
  );
}
