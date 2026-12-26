"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment, useRef, useState, type ReactNode } from "react";
import type { Project } from "../../lib/types";
import { useFormats, useTranslator } from "../ui/locale-provider";
import styles from "./feature.module.css";

export function ProjectGrid({ projects, renderCard, catalog, pageSize = 12 }: {
  projects: Project[];
  renderCard: (project: Project) => ReactNode;
  pageSize?: number;
  catalog?: boolean;
}) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const results = useRef<HTMLDivElement>(null);
  const [requestedPage, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(projects.length / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const start = (page - 1) * pageSize;

  function goToPage(next: number) {
    setPage(next);
    results.current?.focus({ preventScroll: true });
    results.current?.scrollIntoView({ block: "start" });
  }

  return (
    <>
      <div className={styles.cards} data-catalog={catalog} ref={results} tabIndex={-1} role="group" aria-label={t("Project results")}>
        {projects.slice(start, start + pageSize).map((project) => (
          <Fragment key={project.slug}>{renderCard(project)}</Fragment>
        ))}
      </div>
      {pageCount > 1 && (
        <nav className={styles.pagination} aria-label={t("Project pagination")}>
          <button type="button" className="button" disabled={page === 1} onClick={() => goToPage(page - 1)}>
            <ChevronLeft size={20} aria-hidden />{t("Previous page")}
          </button>
          <span role="status">{t("Page {page} of {total}", { page: formatNumber(page), total: formatNumber(pageCount) })}</span>
          <button type="button" className="button primary" disabled={page === pageCount} onClick={() => goToPage(page + 1)}>
            {t("Next page")}<ChevronRight size={20} aria-hidden />
          </button>
        </nav>
      )}
    </>
  );
}
