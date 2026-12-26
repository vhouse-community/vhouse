"use client";

import { CaretLeftIcon, CaretRightIcon, CornersOutIcon, DeviceMobileIcon, DeviceTabletIcon, ImageIcon, ImagesIcon, MonitorIcon } from "@phosphor-icons/react";
import { ImageOff } from "lucide-react";
import Image from "next/image";
import Link from "../ui/locale-link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type SyntheticEvent, type CSSProperties } from "react";
import { getDemoProject } from "../../lib/demo-projects";
import { projectImageKindLabels, projectScreens, projectShowcase, type Project, type ProjectImage } from "../../lib/types";
import { ProjectPreview } from "../home/project-preview";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { MediaViewer, type ViewerItem } from "./media-viewer";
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
const mediaIcons = { mobile: DeviceMobileIcon, web: MonitorIcon, tablet: DeviceTabletIcon, cover: ImageIcon, icon: ImageIcon } as const;

const CARD_SLIDE_MS = 2800;

type Slide =
  | { type: "showcase"; key: string; web: ProjectImage; mobile: ProjectImage; opens: number }
  | { type: "image"; key: string; url: string; alt: string; label: string; kind?: ProjectImage["kind"]; opens: number }
  | { type: "preview"; key: string; opens: -1 };

/** A screenshot in a device frame that matches what it shows. */
/** Let a device frame take the screenshot's own shape so it is never cropped or squeezed. */
function fitFrame(event: SyntheticEvent<HTMLImageElement>) {
  const { naturalWidth, naturalHeight, parentElement } = event.currentTarget;
  if (naturalWidth && naturalHeight) parentElement?.style.setProperty("--shot-ratio", `${naturalWidth} / ${naturalHeight}`);
}

function Screen({ url, alt, kind, eager, onError }: { url: string; alt: string; kind?: ProjectImage["kind"]; eager?: boolean; onError: () => void }) {
  // One silent retry for a slow or dropped connection before the frame shows "Image unavailable".
  const [tries, setTries] = useState(0);
  const src = tries ? `${url}${url.includes("?") ? "&" : "?"}retry=${tries}` : url;
  const image = <Image src={src} alt={alt} width={1200} height={750} unoptimized draggable={false} loading={eager ? "eager" : "lazy"}
    onError={() => (tries ? onError() : setTries(1))} onLoad={fitFrame} />;
  if (kind === "mobile") return <span className={styles.phone}>{image}</span>;
  if (kind === "web" || kind === "tablet") return <span className={styles.browser} data-kind={kind}><i aria-hidden />{image}</span>;
  return <span className={styles.plain}>{image}</span>;
}

/** The website and mobile app shown together: the lead image of every project with both. */
function Showcase({ web, mobile, name, card, eager, onError }: {
  web: ProjectImage; mobile: ProjectImage; name: string; card: boolean; eager?: boolean; onError: (url: string) => void;
}) {
  const t = useTranslator();
  return (
    <span className={styles.showcase}>
      <span className={styles.browser}><i aria-hidden />
        <Image src={web.url} alt={card ? "" : t("{name} website", { name })} width={1200} height={750} unoptimized draggable={false}
          loading={eager ? "eager" : "lazy"} onError={() => onError(web.url)} />
      </span>
      <span className={styles.phone}>
        <Image src={mobile.url} alt={card ? "" : t("{name} mobile app", { name })} width={400} height={860} unoptimized draggable={false}
          loading={eager ? "eager" : "lazy"} onError={() => onError(mobile.url)} onLoad={fitFrame} />
      </span>
    </span>
  );
}

export function ProjectGallery({ project, coverLabel }: { project: Project; coverLabel?: string }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const track = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
  const [viewing, setViewing] = useState<number>();
  const [failed, setFailed] = useState<Record<string, true>>({});
  const card = coverLabel !== undefined;
  const screens = projectScreens(project);
  const demos = !card && !screens.length ? getDemoProject(project)?.photos : undefined;
  const fail = (url: string) => setFailed((images) => ({ ...images, [url]: true }));

  // Everything the viewer can enlarge, in gallery order.
  const viewerItems: ViewerItem[] = screens.length
    ? screens.map(({ url, kind }, index) => ({
      url, label: kind ? t(projectImageKindLabels[kind]) : t("Image {index}", { index: formatNumber(index + 1) }),
      alt: t("Image {index} of {name}", { index: formatNumber(index + 1), name: project.name }),
    }))
    : (demos ?? []).map((photo) => ({ url: `/demo/${photo}.webp`, label: t(photoLabels[photo]), alt: t(photoLabels[photo]) }));
  const showcase = projectShowcase(screens);
  const usableShowcase = showcase && !failed[showcase.web.url] && !failed[showcase.mobile.url] ? showcase : undefined;

  const slides: Slide[] = screens.length ? [
    ...(usableShowcase ? [{ type: "showcase" as const, key: "showcase", ...usableShowcase, opens: screens.indexOf(usableShowcase.web) }] : []),
    ...screens.map(({ url, kind }, index) => ({ type: "image" as const, key: url, url, kind, opens: index, label: viewerItems[index].label ?? "", alt: viewerItems[index].alt })),
  ] : [
    { type: "preview" as const, key: "preview", opens: -1 as const },
    ...viewerItems.map((item, index) => ({ type: "image" as const, key: item.url, url: item.url, label: item.label ?? "", alt: item.alt, opens: index })),
  ];
  const visible = slides;
  const last = visible.length - 1;
  const current = Math.min(selected, last);

  const [manual, setManual] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [inView, setInView] = useState(false);
  const [leaving, setLeaving] = useState<{ index: number; dir: 1 | -1 } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Touch screens have no hover, so a card plays while it is on screen instead.
  const touch = typeof matchMedia === "function" && matchMedia("(hover: none)").matches;
  const playing = !manual && (hovered || (touch && inView));
  useEffect(() => {
    const element = root.current;
    if (!card || !element || last < 1 || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting && entry.intersectionRatio > 0.6), { threshold: [0, 0.6, 1] });
    observer.observe(element);
    return () => observer.disconnect();
  }, [card, last]);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  // Slide to another image: the old one leaves while the new one arrives from the same side.
  const cardGo = (by: number) => {
    const from = Math.min(selected, last);
    const to = (from + by + last + 1) % (last + 1);
    if (to === from) return;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const rtl = getComputedStyle(document.documentElement).direction === "rtl";
      setLeaving({ index: from, dir: (by > 0 ? 1 : -1) * (rtl ? -1 : 1) as 1 | -1 });
      clearTimeout(leaveTimer.current);
      leaveTimer.current = setTimeout(() => setLeaving(null), 520);
    }
    setSelected(to);
  };
  const cardStep = (by: number) => {
    setManual(true);
    cardGo(by);
  };
  // While a card plays, move on to its next image after a short pause.
  useEffect(() => {
    if (!card || !playing || last < 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => cardGo(1), CARD_SLIDE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, playing, current, last]);

  function navigate(index: number) {
    const strip = track.current;
    if (!strip || index < 0 || index > last) return;
    const rtl = getComputedStyle(strip).direction === "rtl";
    strip.scrollTo({ left: index * strip.clientWidth * (rtl ? -1 : 1) });
  }

  function handleKeys(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target !== event.currentTarget) return;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const step = rtl ? -1 : 1;
    const index = { ArrowRight: current + step, ArrowLeft: current - step, Home: 0, End: last }[event.key];
    if (index === undefined) return;
    event.preventDefault();
    navigate(index);
  }

  function frame(slide: Slide, index: number): ReactNode {
    if (slide.type === "preview") return <ProjectPreview project={project} describe={!card} />;
    if (slide.type === "showcase") {
      return <Showcase web={slide.web} mobile={slide.mobile} name={project.name} card={card} eager={index === 0} onError={fail} />;
    }
    if (failed[slide.url]) {
      return <span className={styles.unavailable} role={card ? undefined : "img"} aria-label={card ? undefined : slide.alt}>
        <ImageOff size={22} aria-hidden /> <span>{t("Image unavailable")}</span>
      </span>;
    }
    return <Screen url={slide.url} alt={card ? "" : slide.alt} kind={slide.kind} eager={index === 0} onError={() => fail(slide.url)} />;
  }

  const kind = visible[current]?.type === "image" ? (visible[current] as Extract<Slide, { type: "image" }>).kind : undefined;
  const KindIcon = visible[current]?.type === "showcase" ? ImagesIcon : kind ? mediaIcons[kind] : undefined;
  const kindLabel = visible[current]?.type === "showcase" ? t("Website and mobile app") : kind ? t(projectImageKindLabels[kind]) : undefined;

  if (card) {
    const next = (current + 1) % visible.length;
    return (
      <div ref={root} className={styles.gallery} data-card="" role="group" aria-label={coverLabel} data-playing={playing || undefined}
        style={{ "--slide-ms": `${CARD_SLIDE_MS}ms` } as CSSProperties}
        onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
        <Link className={styles.cardMedia} href={`/projects/${project.slug}`} aria-label={coverLabel} tabIndex={-1}>
          {visible.map((slide, index) => (index === current || index === next || index === leaving?.index) && (
            <span key={slide.key} className={styles.cardSlide} data-active={index === current || index === leaving?.index || undefined}
              data-enter={leaving && index === current ? leaving.dir : undefined} data-leave={leaving?.index === index ? leaving.dir : undefined}>{frame(slide, index)}</span>
          ))}
        </Link>
        {last > 0 && <>
          <button type="button" className={styles.cardStep} data-side="previous" aria-label={t("Previous image")} onClick={() => cardStep(-1)}>
            <CaretLeftIcon size={14} weight="bold" aria-hidden />
          </button>
          <button type="button" className={styles.cardStep} data-side="next" aria-label={t("Next image")} onClick={() => cardStep(1)}>
            <CaretRightIcon size={14} weight="bold" aria-hidden />
          </button>
          {manual && <span className={styles.srOnly} role="status">{t("{index} of {total}", { index: formatNumber(current + 1), total: formatNumber(visible.length) })}</span>}
          <span className={styles.cardDots} aria-hidden="true">
            {visible.map((slide, index) => <i key={slide.key} data-active={index === current || undefined}>
              {index === current && <b key={`${current}-${playing}`} />}
            </i>)}
          </span>
        </>}
      </div>
    );
  }

  return (
    <section className={styles.gallery} aria-label={t("Project images")}>
      <div ref={track} className={styles.track} tabIndex={last ? 0 : undefined} aria-label={last ? t("Project images") : undefined}
        onKeyDown={last ? handleKeys : undefined}
        onScroll={last ? (event) => {
          const { clientWidth, scrollLeft } = event.currentTarget;
          if (clientWidth) setSelected(Math.round(Math.abs(scrollLeft) / clientWidth));
        } : undefined}>
        {visible.map((slide, index) => (
          <div key={slide.key} className={styles.slide} aria-hidden={current !== index || undefined}>
            {slide.opens >= 0 ? (
              <button type="button" className={styles.zoom} tabIndex={current === index ? 0 : -1} onClick={() => setViewing(slide.opens)}
                aria-label={t("View {label} full size", { label: slide.type === "image" ? slide.label : t("Website and mobile app") })}>
                {frame(slide, index)}
                <span className={styles.zoomHint} aria-hidden="true"><CornersOutIcon size={16} weight="bold" /></span>
              </button>
            ) : frame(slide, index)}
          </div>
        ))}
      </div>
      {(last > 0 || KindIcon) && <div className={styles.overlay}>
        {KindIcon && kindLabel && <span className={styles.mediaKind} aria-live="polite"><KindIcon size={14} weight="bold" aria-hidden />{kindLabel}</span>}
        {last > 0 && <span className={styles.position} role="status">{t("{index} of {total}", { index: formatNumber(current + 1), total: formatNumber(visible.length) })}</span>}
      </div>}
      {last > 0 && <>
        <button type="button" className={styles.step} data-side="previous" aria-label={t("Previous image")} aria-disabled={!current} onClick={() => navigate(current - 1)}>
          <CaretLeftIcon size={18} weight="bold" aria-hidden />
        </button>
        <button type="button" className={styles.step} data-side="next" aria-label={t("Next image")} aria-disabled={current === last} onClick={() => navigate(current + 1)}>
          <CaretRightIcon size={18} weight="bold" aria-hidden />
        </button>
        <div className={styles.thumbnails} role="group" aria-label={t("Select an image")}>
          {visible.map((slide, index) => (
            <button type="button" key={slide.key} aria-pressed={current === index} onClick={() => navigate(index)}
              aria-label={slide.type === "showcase" ? t("Website and mobile app") : slide.type === "image" ? slide.label : t("Project preview")}>
              {slide.type === "showcase" ? <Image src={slide.web.url} width={112} height={70} alt="" unoptimized draggable={false} />
                : slide.type === "image" ? (failed[slide.url] ? <ImageOff size={18} aria-hidden /> : <Image src={slide.url} width={112} height={70} alt="" unoptimized draggable={false} />)
                  : <ProjectPreview project={project} />}
            </button>
          ))}
        </div>
      </>}
      {demos && <span className={styles.sample}>{t("Sample preview and inspiration photos")}</span>}
      {viewing !== undefined && viewerItems.length > 0 && <MediaViewer items={viewerItems} start={viewing} onClose={() => setViewing(undefined)} />}
    </section>
  );
}
