"use client";

import { ArrowSquareOutIcon, CaretLeftIcon, CaretRightIcon, XIcon } from "@phosphor-icons/react";
import Image from "next/image";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useFormats, useTranslator } from "../ui/locale-provider";
import styles from "./media-viewer.module.css";

export interface ViewerItem {
  url: string;
  alt: string;
  label?: string;
}

/** A full-screen, swipeable image viewer opened from a project gallery. */
export function MediaViewer({ items, start, onClose }: { items: ViewerItem[]; start: number; onClose: () => void }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(start);
  const last = items.length - 1;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    const strip = track.current;
    if (strip) {
      const rtl = getComputedStyle(strip).direction === "rtl";
      strip.scrollTo({ left: start * strip.clientWidth * (rtl ? -1 : 1), behavior: "instant" });
    }
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      // Leave the dialog open: closing it here would fire onClose during Strict Mode's effect replay.
      // Removing the element on unmount ends the modal state anyway.
      document.documentElement.style.overflow = previousOverflow;
    };
  }, [start]);

  function go(next: number) {
    const strip = track.current;
    if (!strip || next < 0 || next > last) return;
    const rtl = getComputedStyle(strip).direction === "rtl";
    strip.scrollTo({ left: next * strip.clientWidth * (rtl ? -1 : 1) });
  }

  function keys(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const step = rtl ? -1 : 1;
    const next = { ArrowRight: index + step, ArrowLeft: index - step, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    go(next);
  }

  const current = items[index] ?? items[0];
  return (
    <dialog ref={dialog} className={styles.viewer} aria-label={t("Image viewer")} onClose={onClose} onKeyDown={keys}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <header className={styles.bar}>
        <button type="button" className={styles.round} autoFocus onClick={() => dialog.current?.close()} aria-label={t("Close")}>
          <XIcon size={20} weight="bold" aria-hidden />
        </button>
        <div className={styles.caption} aria-live="polite">
          {current.label && <strong>{current.label}</strong>}
          {last > 0 && <span>{t("{index} of {total}", { index: formatNumber(index + 1), total: formatNumber(items.length) })}</span>}
        </div>
        <a className={styles.round} href={current.url} target="_blank" rel="noopener noreferrer" aria-label={t("Open original image")}>
          <ArrowSquareOutIcon size={20} weight="bold" aria-hidden />
        </a>
      </header>
      <div ref={track} className={styles.track} onScroll={(event) => {
        const { clientWidth, scrollLeft } = event.currentTarget;
        if (clientWidth) setIndex(Math.min(last, Math.round(Math.abs(scrollLeft) / clientWidth)));
      }}>
        {items.map((item, position) => (
          <figure key={item.url} className={styles.slide} aria-hidden={position !== index || undefined}
            onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
            <Image src={item.url} alt={item.alt} width={1600} height={1000} unoptimized draggable={false}
              loading={Math.abs(position - start) <= 1 ? "eager" : "lazy"} />
          </figure>
        ))}
      </div>
      {last > 0 && <>
        <button type="button" className={`${styles.round} ${styles.step}`} data-side="previous" aria-label={t("Previous image")}
          aria-disabled={index === 0} onClick={() => go(index - 1)}><CaretLeftIcon size={22} weight="bold" aria-hidden /></button>
        <button type="button" className={`${styles.round} ${styles.step}`} data-side="next" aria-label={t("Next image")}
          aria-disabled={index === last} onClick={() => go(index + 1)}><CaretRightIcon size={22} weight="bold" aria-hidden /></button>
        <div className={styles.thumbs} role="group" aria-label={t("Select an image")}>
          {items.map((item, position) => (
            <button type="button" key={item.url} aria-pressed={position === index} aria-label={item.label ?? item.alt} onClick={() => go(position)}>
              <Image src={item.url} alt="" width={96} height={64} unoptimized draggable={false} />
            </button>
          ))}
        </div>
      </>}
    </dialog>
  );
}
