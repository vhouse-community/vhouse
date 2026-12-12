"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import { ImagePlus, Star, X } from "lucide-react";
import Image from "next/image";
import { useId, useState } from "react";
import { projectImageKindLabels, type ProjectImage, type ProjectImageKind } from "../../lib/types";
import { FilterSelect } from "../ui/select";
import { Status } from "./shared";
import styles from "./project-editor.module.css";

export type ImageDraft = (ProjectImage | { data: string; url: string; kind?: ProjectImageKind | null }) & { key: string };
const limit = 5;

class ImagePreparationError extends Error {}

async function prepareImage(file: File): Promise<ImageDraft> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20 * 1024 * 1024) {
    throw new ImagePreparationError("Choose a PNG, JPEG, or WebP image up to 20 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = objectUrl;
    await image.decode();
    if (image.naturalWidth * image.naturalHeight > 40_000_000) {
      throw new ImagePreparationError("This image is too large. Choose a smaller one.");
    }
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new ImagePreparationError("Your browser could not prepare this image.");
    let scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));

    for (let step = 0; step < 5; step++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = "#12141a";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const webp = canvas.toDataURL("image/webp", .82);
      const url = webp.startsWith("data:image/webp;") ? webp : canvas.toDataURL("image/jpeg", .8);
      const data = url.split(",")[1];
      if (data && data.length <= Math.floor(512 * 1024 / 3) * 4) return { key: crypto.randomUUID(), url, data };
      scale *= .75;
    }
    throw new ImagePreparationError("This image is still too large. Choose a smaller one.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProjectImages({ images, onChange, processing, onProcessing, disabled }: {
  images: ImageDraft[];
  onChange: (images: ImageDraft[]) => void;
  processing: boolean;
  onProcessing: (processing: boolean) => void;
  disabled: boolean;
}) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const id = useId();
  const [notice, setNotice] = useState("");
  const kinds = [["", t("Unspecified")], ...Object.entries(projectImageKindLabels).map(([value, label]) => [value, t(label)])] as [string, string][];

  async function add(files: File[]) {
    if (!files.length) return;
    setNotice("");
    const available = limit - images.length;
    const added: ImageDraft[] = [];
    const warnings: string[] = [];
    if (files.length > available) warnings.push(t("You can add up to five images."));
    onProcessing(true);
    try {
      for (const file of files.slice(0, available)) {
        try {
          added.push(await prepareImage(file));
        } catch (error) {
          warnings.push(error instanceof ImagePreparationError ? t(error.message) : t("Could not open one of the images."));
        }
      }
      if (added.length) onChange([...images, ...added]);
      setNotice([...new Set(warnings)].join(" "));
    } finally {
      onProcessing(false);
    }
  }

  return (
    <fieldset className={styles.media} disabled={disabled || processing}>
      <legend>{t("Product images")} <bdi>({t("{count} of {limit}", { count: formatNumber(images.length), limit: formatNumber(limit) })})</bdi></legend>
      <p id={`${id}-hint`}>{t("Add one to five images. The first appears on your product card.")}</p>
      {!images.length && !processing && <p id={`${id}-required`} role="status">{t("At least one image is required to publish or update a project.")}</p>}
      <ol className={styles.imageList}>
        {images.map((image, index) => (
          <li key={image.key} className={styles.thumbnail} data-cover={index === 0 || undefined}>
            <Image src={image.url} alt={t("Image {index}", { index: formatNumber(index + 1) })} width={240} height={150} unoptimized />
            <div className={styles.imageKind}>
              <FilterSelect label={t("Image {index} type", { index: formatNumber(index + 1) })} value={image.kind ?? ""}
                variant="field" options={kinds} disabled={disabled || processing} onChange={(kind) => onChange(images.map((item) =>
                  item.key === image.key ? { ...item, kind: (kind || null) as ProjectImageKind | null } : item))} />
            </div>
            <div className={styles.imageActions}>
              {index === 0 ? <span><Star size={14} aria-hidden /> {t("Cover")}</span> :
                <button type="button" onClick={() => onChange([image, ...images.filter((item) => item.key !== image.key)])}
                  aria-label={t("Select image {index} as cover", { index: formatNumber(index + 1) })}><Star size={17} aria-hidden /></button>}
              <button type="button" onClick={() => {
                setNotice("");
                onChange(images.filter((item) => item.key !== image.key));
              }}
                aria-label={t("Remove image {index}", { index: formatNumber(index + 1) })}><X size={18} aria-hidden /></button>
            </div>
          </li>
        ))}
      </ol>
      {images.length < limit && (
        <div className={styles.picker}>
          <input id={id} type="file" accept="image/png,image/jpeg,image/webp" multiple aria-describedby={!images.length && !processing ? `${id}-hint ${id}-required` : `${id}-hint`}
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              void add(files);
            }} />
          <label htmlFor={id}><ImagePlus size={23} aria-hidden /><strong>{t("Add images")}</strong><small>{t("PNG, JPEG or WebP")}</small></label>
        </div>
      )}
      {processing && <p role="status">{t("Preparing images…")}</p>}
      {notice && <Status error>{notice}</Status>}
    </fieldset>
  );
}
