"use client";

import { ImagePlus, Star, X } from "lucide-react";
import Image from "next/image";
import { useId, useState } from "react";
import { formatNumber, type ProjectImage } from "../../lib/types";
import { Status } from "./shared";
import styles from "./project-editor.module.css";

export type ImageDraft = (ProjectImage | { data: string; url: string }) & { key: string };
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
  const id = useId();
  const [notice, setNotice] = useState("");

  async function add(files: File[]) {
    if (!files.length) return;
    setNotice("");
    const available = limit - images.length;
    const added: ImageDraft[] = [];
    const warnings: string[] = [];
    if (files.length > available) warnings.push("You can add up to five images.");
    onProcessing(true);
    try {
      for (const file of files.slice(0, available)) {
        try {
          added.push(await prepareImage(file));
        } catch (error) {
          warnings.push(error instanceof ImagePreparationError ? error.message : "Could not open one of the images.");
        }
      }
      onChange([...images, ...added]);
      setNotice([...new Set(warnings)].join(" "));
    } finally {
      onProcessing(false);
    }
  }

  return (
    <fieldset className={styles.media} disabled={disabled || processing}>
      <legend>Product images <span dir="ltr">({formatNumber(images.length)} of {formatNumber(limit)})</span></legend>
      <p id={`${id}-hint`}>Add up to five images. The first appears on your product card.</p>
      <ol className={styles.imageList}>
        {images.map((image, index) => (
          <li key={image.key} className={styles.thumbnail}>
            <Image src={image.url} alt={`Image ${formatNumber(index + 1)}`} width={240} height={150} unoptimized />
            <div className={styles.imageActions}>
              {index === 0 ? <span><Star size={14} aria-hidden /> Cover</span> :
                <button type="button" onClick={() => onChange([image, ...images.filter((item) => item.key !== image.key)])}
                  aria-label={`Select image ${formatNumber(index + 1)} as cover`}><Star size={17} aria-hidden /></button>}
              <button type="button" onClick={() => onChange(images.filter((item) => item.key !== image.key))}
                aria-label={`Remove image ${formatNumber(index + 1)}`}><X size={18} aria-hidden /></button>
            </div>
          </li>
        ))}
      </ol>
      {images.length < limit && (
        <div className={styles.picker}>
          <input id={id} type="file" accept="image/png,image/jpeg,image/webp" multiple aria-describedby={`${id}-hint`}
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              void add(files);
            }} />
          <label htmlFor={id}><ImagePlus size={23} aria-hidden /><strong>Add images</strong><small>PNG, JPEG or WebP</small></label>
        </div>
      )}
      {processing && <p role="status">Preparing images…</p>}
      {notice && <Status error>{notice}</Status>}
    </fieldset>
  );
}
