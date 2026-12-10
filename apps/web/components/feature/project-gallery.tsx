"use client";

import { ArrowLeft, ArrowRight, Image as ImageIcon, ImageOff, Maximize2, Monitor, Smartphone, Tablet, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type KeyboardEvent, type UIEvent } from "react";
import { getDemoProject } from "../../lib/demo-projects";
import { projectImageKindLabels, type Project } from "../../lib/types";
import { ProjectPreview } from "../home/project-preview";
import { useFormats, useTranslator } from "../ui/locale-provider";
import styles from "./project-gallery.module.css";

const photoLabels: Record<string, string> = {
  workspace: "Desk and development setup",
  studio: "Team workspace",
  mobile: "Mobile phone and apps",
  landscape: "Nature and hiking trails",
  arcade: "Arcade games",
  space: "Earth from orbit",
  winter: "Winter landscape",
};
const mediaIcons = { mobile: Smartphone, web: Monitor, tablet: Tablet, cover: ImageIcon } as const;

export function ProjectGallery({ project, coverLabel }: { project: Project; coverLabel?: string }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const track = useRef<HTMLElement | null>(null);
  const fullImage = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(0);
  const [coverDimensions, setCoverDimensions] = useState<{ url: string; portrait: boolean }>();
  const [failed, setFailed] = useState<Record<string, true>>({});
  const card = coverLabel !== undefined;
  const uploads = project.images ?? [];
  const demos = !card && !uploads.length ? getDemoProject(project)?.photos : undefined;
  const slides = uploads.length
    ? uploads.map(({ url }, index) => ({
      url, label: t("Image {index}", { index: formatNumber(index + 1) }),
      alt: t("Image {index} of {name}", { index: formatNumber(index + 1), name: project.name }),
    }))
    : [
      { url: "", label: t("Project preview"), alt: "" },
      ...(demos ?? []).map((photo) => ({ url: `/demo/${photo}.webp`, label: t(photoLabels[photo]), alt: t(photoLabels[photo]) })),
    ];
  const current = Math.min(selected, slides.length - 1);
  const last = slides.length - 1;
  const viewable = !card && slides[current].url && !failed[slides[current].url];
  const cover = uploads[0];
  const portrait = cover && (coverDimensions?.url === cover.url ? coverDimensions.portrait : cover.kind === "mobile");
  const kind = uploads[current]?.kind;
  const KindIcon = kind && mediaIcons[kind];

  function navigate(index: number) {
    const strip = track.current;
    if (!strip || index < 0 || index > last) return;
    const rtl = getComputedStyle(strip).direction === "rtl";
    strip.scrollTo({ left: index * strip.clientWidth * (rtl ? -1 : 1) });
  }

  function handleKeys(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const step = rtl ? -1 : 1;
    const index = { ArrowRight: current + step, ArrowLeft: current - step, Home: 0, End: last }[event.key];
    if (index === undefined) return;
    event.preventDefault();
    navigate(index);
  }

  const trackProps = {
    className: styles.track,
    ref: (element: HTMLElement | null) => { track.current = element; },
    onKeyDown: last ? handleKeys : undefined,
    onScroll: last ? (event: UIEvent<HTMLElement>) => {
      const { clientWidth, scrollLeft } = event.currentTarget;
      if (clientWidth) setSelected(Math.round(Math.abs(scrollLeft) / clientWidth));
    } : undefined,
  };

  const frames = slides.map(({ url, alt }, index) => (
    <div key={url || "preview"} className={styles.slide} aria-hidden={current !== index || undefined}>
      {!url ? <ProjectPreview project={project} describe={!card} />
        : failed[url] ? <div className={styles.unavailable} role={card ? undefined : "img"} aria-label={card ? undefined : alt}>
          <ImageOff size={22} aria-hidden /> <span>{t("Image unavailable")}</span>
        </div> : <Image src={url} alt={card ? "" : alt} width={900} height={506}
          loading={!card && index === 0 ? "eager" : "lazy"} unoptimized draggable={false}
          onLoad={!card && index === 0 ? ({ currentTarget: image }) => {
            setCoverDimensions({ url, portrait: image.naturalHeight > image.naturalWidth });
          } : undefined}
          onError={() => setFailed((images) => ({ ...images, [url]: true }))} />}
    </div>
  ));

  return (
    <section className={styles.gallery} data-card={card || undefined} data-portrait={!card && portrait || undefined} data-kind={kind ?? undefined}
      aria-label={card ? (last ? t("{name} images", { name: project.name }) : undefined) : t("Project images")}>
      {card ? <Link {...trackProps} href={`/projects/${project.slug}`} aria-label={coverLabel}>{frames}</Link>
        : <div {...trackProps} aria-label={last ? t("Project images") : undefined} tabIndex={last ? 0 : undefined}>{frames}</div>}
      {(last > 0 || KindIcon || viewable) && <div className={styles.controls}>
        <div className={styles.mediaToolbar}>
          {KindIcon && kind && <span className={styles.mediaKind} aria-live="polite"><KindIcon size={14} aria-hidden />{t(projectImageKindLabels[kind])}</span>}
          {last > 0 && <div className={styles.pagination}>
            <button type="button" aria-label={t("Previous image")} aria-disabled={!current} onClick={() => navigate(current - 1)}>
              <ArrowLeft size={17} aria-hidden />
            </button>
            <span role="status" className={styles.position}>{t("{index} of {total}", {
              index: formatNumber(current + 1), total: formatNumber(slides.length),
            })}</span>
            <button type="button" aria-label={t("Next image")} aria-disabled={current === last} onClick={() => navigate(current + 1)}>
              <ArrowRight size={17} aria-hidden />
            </button>
          </div>}
          {viewable && <button type="button" className={styles.expand} aria-label={t("View full image")} title={t("View full image")}
            onClick={() => fullImage.current?.showModal()}><Maximize2 size={17} aria-hidden /></button>}
        </div>
        {!card && last > 0 && <div className={styles.thumbnails} role="group" aria-label={t("Select an image")}>
          {slides.map(({ url, label }, index) => (
            <button type="button" key={url || "preview"} aria-pressed={current === index} aria-label={label} onClick={() => navigate(index)}>
              {failed[url] ? <ImageOff size={18} aria-hidden /> : url
                ? <Image src={url} width={112} height={64} alt="" unoptimized draggable={false} />
                : <ProjectPreview project={project} />}
            </button>
          ))}
        </div>}
      </div>}
      {viewable && <dialog ref={fullImage} className={styles.fullImage} aria-label={t("View full image")}>
        <div>
          <button type="button" className="button" autoFocus onClick={() => fullImage.current?.close()}>
            <X size={17} aria-hidden />{t("Close")}
          </button>
          <Image src={slides[current].url} alt={slides[current].alt} width={900} height={506} unoptimized loading="lazy" />
        </div>
      </dialog>}
      {demos && <span className={styles.sample}>{t("Sample preview and inspiration photos")}</span>}
    </section>
  );
}
