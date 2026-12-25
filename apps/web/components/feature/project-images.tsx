"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import { AppWindowIcon, ImagesIcon, StarIcon, TrashIcon, UploadSimpleIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import Image from "next/image";
import { useId, useState } from "react";
import { projectImageKindLabels, type ProjectImage, type ProjectImageKind } from "../../lib/types";
import { FilterSelect } from "../ui/select";
import { Status } from "./shared";
import styles from "./project-editor.module.css";

export type ImageDraft = (ProjectImage | { data: string; url: string; kind?: ProjectImageKind | null }) & { key: string };
const limit = 5;

class ImagePreparationError extends Error {}

async function prepareImage(file: File, icon = false): Promise<ImageDraft> {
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
    // Icons are cropped to a centered square so they sit cleanly next to the project name.
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const source = icon
      ? { x: (image.naturalWidth - side) / 2, y: (image.naturalHeight - side) / 2, width: side, height: side }
      : { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight };
    let scale = Math.min(1, (icon ? 512 : 1600) / Math.max(source.width, source.height));

    for (let step = 0; step < 5; step++) {
      canvas.width = Math.max(1, Math.round(source.width * scale));
      canvas.height = Math.max(1, Math.round(source.height * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (!icon) {
        context.fillStyle = "#12141a";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, source.x, source.y, source.width, source.height, 0, 0, canvas.width, canvas.height);
      const webp = canvas.toDataURL("image/webp", .82);
      let url = webp;
      if (!webp.startsWith("data:image/webp;")) {
        // JPEG has no transparency, so give icons the same dark backdrop as screenshots.
        context.globalCompositeOperation = "destination-over";
        context.fillStyle = "#12141a";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.globalCompositeOperation = "source-over";
        url = canvas.toDataURL("image/jpeg", .8);
      }
      const data = url.split(",")[1];
      if (data && data.length <= Math.floor(512 * 1024 / 3) * 4) {
        return { key: crypto.randomUUID(), url, data, kind: icon ? "icon" : undefined };
      }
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
  const icon = images.find(({ kind }) => kind === "icon");
  const screens = images.filter(({ kind }) => kind !== "icon");
  const showsProduct = screens.some(({ kind }) => kind === "web" || kind === "mobile");
  const kinds = [["", t("Unspecified")], ...Object.entries(projectImageKindLabels)
    .filter(([value]) => value !== "icon")
    .map(([value, label]) => [value, t(label)])] as [string, string][];
  const update = (nextScreens: ImageDraft[], nextIcon: ImageDraft | null | undefined = icon) =>
    onChange(nextIcon ? [nextIcon, ...nextScreens] : nextScreens);

  async function add(files: File[]) {
    if (!files.length) return;
    setNotice("");
    const available = limit - screens.length;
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
      if (added.length) update([...screens, ...added]);
      setNotice([...new Set(warnings)].join(" "));
    } finally {
      onProcessing(false);
    }
  }

  async function addIcon(file: File | undefined) {
    if (!file) return;
    setNotice("");
    onProcessing(true);
    try {
      update(screens, await prepareImage(file, true));
    } catch (error) {
      setNotice(error instanceof ImagePreparationError ? t(error.message) : t("Could not open one of the images."));
    } finally {
      onProcessing(false);
    }
  }

  return (
    <fieldset className={styles.media} disabled={disabled || processing}>
      <legend>{t("Product images")} <bdi>({t("{count} of {limit}", { count: formatNumber(screens.length), limit: formatNumber(limit) })})</bdi></legend>
      <div className={styles.iconField}>
        <span className={styles.iconPreview} data-empty={!icon || undefined}>
          {icon ? <Image src={icon.url} alt={t("App icon")} width={128} height={128} unoptimized /> : <AppWindowIcon size={26} aria-hidden />}
        </span>
        <div>
          <strong>{t("App icon")}</strong>
          <small>{t("A square logo shown next to your project name. It stays out of the gallery.")}</small>
          <div className={styles.iconActions}>
            <span className={styles.iconPicker}>
              <input id={`${id}-icon`} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                void addIcon(file);
              }} />
              <label htmlFor={`${id}-icon`} className="button">
                <UploadSimpleIcon size={17} aria-hidden />{icon ? t("Replace icon") : t("Upload icon")}
              </label>
            </span>
            {icon && <button type="button" className="button" onClick={() => update(screens, null)}>
              <TrashIcon size={17} aria-hidden />{t("Remove icon")}
            </button>}
          </div>
        </div>
      </div>
      <p id={`${id}-hint`}>{t("Add one to five screenshots. Lead with your website and mobile app UI: the first web and mobile screenshots appear together on your project card.")}</p>
      {!screens.length && !processing && <p id={`${id}-required`} role="status">{t("At least one image is required to publish or update a project.")}</p>}
      {screens.length > 0 && !showsProduct && <p role="status" className={styles.mediaWarning}>
        <WarningCircleIcon size={17} aria-hidden />{t("Mark at least one screenshot as Web UI or Mobile UI so people see the real product first.")}
      </p>}
      <ol className={styles.imageList}>
        {screens.map((image, index) => (
          <li key={image.key} className={styles.thumbnail} data-cover={index === 0 || undefined}>
            <Image src={image.url} alt={t("Image {index}", { index: formatNumber(index + 1) })} width={240} height={150} unoptimized />
            <div className={styles.imageKind}>
              <FilterSelect label={t("Image {index} type", { index: formatNumber(index + 1) })} value={image.kind ?? ""}
                variant="field" options={kinds} disabled={disabled || processing} onChange={(kind) => update(screens.map((item) =>
                  item.key === image.key ? { ...item, kind: (kind || null) as ProjectImageKind | null } : item))} />
            </div>
            <div className={styles.imageActions}>
              {index === 0 ? <span><StarIcon size={14} weight="fill" aria-hidden /> {t("Cover")}</span> :
                <button type="button" onClick={() => update([image, ...screens.filter((item) => item.key !== image.key)])}
                  aria-label={t("Select image {index} as cover", { index: formatNumber(index + 1) })}><StarIcon size={17} aria-hidden /></button>}
              <button type="button" onClick={() => {
                setNotice("");
                update(screens.filter((item) => item.key !== image.key));
              }}
                aria-label={t("Remove image {index}", { index: formatNumber(index + 1) })}><XIcon size={18} aria-hidden /></button>
            </div>
          </li>
        ))}
      </ol>
      {screens.length < limit && (
        <div className={styles.picker}>
          <input id={id} type="file" accept="image/png,image/jpeg,image/webp" multiple aria-describedby={!screens.length && !processing ? `${id}-hint ${id}-required` : `${id}-hint`}
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              void add(files);
            }} />
          <label htmlFor={id}><ImagesIcon size={26} weight="duotone" aria-hidden /><strong>{t("Add images")}</strong><small>{t("PNG, JPEG or WebP")}</small></label>
        </div>
      )}
      {processing && <p role="status">{t("Preparing images…")}</p>}
      {notice && <Status error>{notice}</Status>}
    </fieldset>
  );
}
