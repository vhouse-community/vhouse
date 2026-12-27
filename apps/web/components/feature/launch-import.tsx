"use client";

import { useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { track } from "../../lib/product-events";
import { useTranslator } from "../ui/locale-provider";
import { Status } from "./shared";
import styles from "./feature.module.css";

export type LaunchSuggestion = { name: string; tagline: string; description: string; imageUrl?: string };

export function LaunchImport({ initialUrl, onApply, disabled }: {
  initialUrl?: string; disabled: boolean; onApply: (url: string, suggestion?: LaunchSuggestion) => void;
}) {
  const t = useTranslator();
  const [url, setUrl] = useState(initialUrl ?? "");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [suggestion, setSuggestion] = useState<LaunchSuggestion>();
  const [applied, setApplied] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || disabled) return;
    const value = url.trim();
    const parsed = URL.canParse(value) ? new URL(value) : undefined;
    if (!parsed || !["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      setFailed(true);
      return;
    }

    onApply(value);
    setPending(true);
    setFailed(false);
    setApplied(false);
    setSuggestion(undefined);
    try {
      const result = await api<LaunchSuggestion>("/projects/link-preview", {
        method: "POST", body: JSON.stringify({ url: value }),
      });
      if (result.name || result.tagline || result.imageUrl) setSuggestion(result);
      else setFailed(true);
    } catch { setFailed(true); }
    finally { setPending(false); }
  }

  return <section id="launch-import" className={styles.editorSection} aria-labelledby="launch-import-title">
    <h2 id="launch-import-title">{t("Start from a website")}</h2>
    <form className={styles.form} onSubmit={submit}>
      <label>{t("Website to import")}
        <input type="url" required maxLength={2048} dir="ltr" placeholder="https://example.com" value={url}
          disabled={pending || disabled} onChange={(event) => {
            setUrl(event.target.value);
            setSuggestion(undefined);
            setFailed(false);
            setApplied(false);
          }} />
      </label>
      <button className="button" disabled={pending || disabled}>{t(pending ? "Reading website…" : "Import project details")}</button>
    </form>
    {failed && <Status>{t("Could not import details. You can fill them in manually.")}</Status>}
    {suggestion && <div>
      {(suggestion.name || suggestion.description) && <p dir="auto">
        <bdi>{suggestion.name}</bdi>{suggestion.name && suggestion.description ? " · " : ""}<bdi>{suggestion.description}</bdi>
      </p>}
      <div className={styles.actions}>
        {(suggestion.name || suggestion.tagline) && <button className="button" type="button" disabled={disabled || applied} onClick={() => {
          onApply(url.trim(), suggestion);
          track("launch_import_apply", { surface: "submit" });
          setApplied(true);
        }}>{t("Fill empty fields")}</button>}
        {suggestion.imageUrl && <a className="button" href={suggestion.imageUrl} target="_blank" rel="noopener noreferrer">
          {t("Review suggested image")}
        </a>}
      </div>
      {applied && <Status>{t("Review the project details before publishing.")}</Status>}
    </div>}
  </section>;
}
