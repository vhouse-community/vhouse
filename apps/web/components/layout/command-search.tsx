"use client";

import { useLocale, useTranslator } from "../ui/locale-provider";
import { searchableTagline } from "../../lib/project-languages";
import { ArrowUpRight, Box, MessageSquare, Search, UserRound, X } from "lucide-react";
import Link from "../ui/locale-link";
import { usePathname } from "../../lib/locale-navigation";
import { useEffect, useRef, useState, type RefObject } from "react";
import { api } from "../../lib/api";
import { projectOwners, type Maker, type Post, type Project } from "../../lib/types";

const sources = [
  { kind: "project", label: "Products", icon: Box },
  { kind: "maker", label: "Builders", icon: UserRound },
  { kind: "post", label: "Discussions", icon: MessageSquare },
] as const;

type Result = {
  key: string;
  kind: typeof sources[number]["kind"];
  title: string;
  details: string;
  keywords?: string;
  href: string;
};

function normalize(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\s\u200c]+/g, "");
}

export function CommandSearch({ onClose, trigger }: {
  onClose: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const t = useTranslator();
  const locale = useLocale();
  const path = usePathname();
  const openedAt = useRef(path);
  useEffect(() => { if (path !== openedAt.current) onClose(); }, [path, onClose]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Result[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const normalized = normalize(query);

  useEffect(() => {
    const dialog = dialogRef.current;
    const active = document.activeElement;
    const returnTo = active instanceof HTMLElement && active !== document.body ? active : trigger.current;
    dialog?.showModal();
    inputRef.current?.focus();
    return () => {
      dialog?.close();
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    };
  }, [trigger]);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.allSettled([
      api<Project[]>(`/projects?locale=${locale}`, options).then((projects) => projects.map((project): Result => ({
        key: project.slug, kind: "project", title: project.name, details: [searchableTagline(project), ...project.tags].join(" "),
        href: `/projects/${project.slug}`,
        keywords: projectOwners(project).map(({ name, handle }) => `${name} @${handle}`).join(" "),
      }))),
      api<Maker[]>("/makers", options).then((makers) => makers.map((maker): Result => ({
        key: maker.handle, kind: "maker", title: maker.name, details: `@${maker.handle}`, href: `/builders/${maker.handle}`,
      }))),
      api<Post[]>("/posts?kind=discussion", options).then((posts) => posts.map((post): Result => ({
        key: post.id, kind: "post", title: post.title, details: post.body, href: `/community/posts/${encodeURIComponent(post.id)}`,
      }))),
    ]).then((responses) => {
      if (controller.signal.aborted) return;
      setFailed(responses.some((response) => response.status === "rejected"));
      setResults(responses.flatMap((response) => response.status === "fulfilled" ? response.value : []));
    });
    return () => controller.abort();
  }, [attempt, locale]);

  const matches = results?.filter((result) =>
    [result.title, result.details, result.keywords ?? ""].some((value) => normalize(value).includes(normalized))) ?? [];

  async function dismiss() {
    const dialog = dialogRef.current;
    if (!dialog || dialog.hasAttribute("data-closing")) return;
    dialog.setAttribute("data-closing", "");
    const transitions = dialog.getAnimations().filter(animation => animation instanceof CSSTransition);
    await Promise.allSettled(transitions.map(animation => animation.finished));
    if (dialog.isConnected) onClose();
  }

  return (
    <dialog className="command-dialog glass-surface" ref={dialogRef} aria-label={t("Search vhouse")} onCancel={(event) => { event.preventDefault(); void dismiss(); }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        void dismiss();
      }}
      onClick={(event) => { if (event.target === event.currentTarget) void dismiss(); }}>
      <div className="command-inner">
        <div className="command-field">
          <Search size={20} aria-hidden="true" />
          <input ref={inputRef} dir="auto" value={query} onChange={(event) => setQuery(event.target.value)} type="search"
            aria-label={t("Search products, builders, and discussions")} placeholder={t("Product, builder, or discussion…")} />
          <button type="button" className="icon-button" aria-label={t("Close search")} onClick={dismiss}><X size={18} aria-hidden /></button>
        </div>
        <div className="command-results">
          {!results && <p role="status">{t("Loading results…")}</p>}
          {failed && (
            <div className="command-warning">
              <span role="status">{matches.length ? t("Some results could not be loaded.") : t("Could not search across all sections.")}</span>
              <button className="button" type="button" onClick={() => {
                inputRef.current?.focus();
                setFailed(false);
                setResults(null);
                setAttempt((value) => value + 1);
              }}>{t("Try again")}</button>
            </div>
          )}
          {results && !failed && !matches.length && <p role="status">{t("No results found.")}</p>}
          {sources.map(({ kind, label, icon: Icon }) => {
            const matchesInGroup = matches.filter((item) => item.kind === kind);
            const group = normalized ? matchesInGroup : matchesInGroup.slice(0, 4);
            if (!group.length) return null;
            return (
              <section key={kind}>
                <h2>{t(label)}</h2>
                {group.map((item) => (
                  <Link key={item.key} href={item.href} onNavigate={() => { if (item.href === path) void dismiss(); }}>
                    <Icon size={17} aria-hidden /><span dir="auto">{item.title}</span><ArrowUpRight size={14} aria-hidden />
                  </Link>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
