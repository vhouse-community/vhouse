"use client";

import { DirectoryNav } from "../ai-directory/nav";
import Link from "../ui/locale-link";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { track } from "../../lib/product-events";
import { iranAccessLabels, type IranAccessReview, type IranDirectory } from "../../lib/tools";
import styles from "./tools.module.css";

export function IranReviewDetails({ review }: { review?: IranAccessReview | null }) {
  const t = useTranslator();
  const { formatDate } = useFormats();
  return (
    <div className={styles.iranEvidence}>
      <strong>{t(iranAccessLabels[review?.status ?? "unknown"])}</strong>
      {review ? <>
        <p>{t(review.note)}</p>
        <p className={styles.credit}>
          <a href={review.source} target="_blank" rel="noreferrer">
            {t(review.basis === "connection" ? "Connection test" : "Provider documentation")}
          </a>
          {" · "}
          <time dateTime={review.checkedAt}>{t("Reviewed {date}", { date: formatDate(review.checkedAt) })}</time>
        </p>
      </> : <p>{t("No editorial access review yet.")}</p>}
    </div>
  );
}

export function IranDirectoryBoard({ directory }: { directory: IranDirectory | null }) {
  const t = useTranslator();
  return (
    <div className={`shell ${styles.shell} ${styles.wide}`}>
      <DirectoryNav active="iran" />
      <header className={styles.hero}>
        <h1>{t("Works in Iran")}</h1>
        <p>{t("See provider region policies and offline options. We mark reviews out of date after 90 days.")}</p>
        <div className={styles.heroLinks}>
          <Link href="/tools/advisor" onClick={() => track("iran_directory_action", { method: "advisor", surface: "iran_directory" })}>{t("Ask the tool advisor")}</Link>
          <Link href="/projects" onClick={() => track("iran_directory_action", { method: "projects", surface: "iran_directory" })}>{t("Browse projects")}</Link>
        </div>
      </header>
      <section className={styles.entrySection} aria-labelledby="iran-directory-reviews">
        <h2 id="iran-directory-reviews">{t("Access reviews")}</h2>
        <nav className={styles.heroLinks} aria-label={t("Filter directory by access")}>
          {Object.entries(iranAccessLabels).map(([status, label]) => (
            <Link key={status} href={`/tools?iran=${status}`}>{t(label)}</Link>
          ))}
        </nav>
        {directory ? <ul className={styles.alternativeGrid}>
          {directory.items.map((review) => (
            <li className={styles.alternativeCard} key={review.name}>
              <div className={styles.alternativeHead}>
                <h3>{review.slug ? <Link href={`/tools/${encodeURIComponent(review.slug)}`}>{review.name}</Link> : review.name}</h3>
              </div>
              <IranReviewDetails review={review} />
              {review.projects.length > 0 && (
                <ul className={styles.projectGrid} aria-label={t("Projects built with this tool")}>
                  {review.projects.map((project) => <li key={project.slug}>
                    <Link href={`/projects/${encodeURIComponent(project.slug)}`}
                      onClick={() => track("iran_directory_action", { method: "project", surface: "iran_directory", project_id: project.slug })}>
                      <strong dir="auto">{project.name}</strong>
                    </Link>
                  </li>)}
                </ul>
              )}
            </li>
          ))}
        </ul> : <p role="status">{t("Could not load access reviews. Refresh to try again.")}</p>}
      </section>
    </div>
  );
}
