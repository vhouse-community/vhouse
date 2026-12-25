import { BadRequestException } from "@nestjs/common";
import sharp from "sharp";

type UploadedImage = { data: Uint8Array; mimeType: string };

const maxInputPixels = 16_000_000;
const imageOptions = { failOn: "warning" as const, limitInputPixels: maxInputPixels };

export async function validateUploadedImage(image: UploadedImage): Promise<void> {
  try {
    const decoder = sharp(Buffer.from(image.data), imageOptions);
    const metadata = await decoder.metadata();
    const expected = image.mimeType === "image/jpeg" ? "jpeg" : image.mimeType === "image/webp" ? "webp" : "";
    if (!expected || metadata.format !== expected || !metadata.width || !metadata.height ||
        metadata.width * metadata.height > maxInputPixels || (metadata.pages ?? 1) !== 1) throw new Error("Invalid image.");
    // Header checks/metadata alone accept truncated, marker-only files. stats()
    // decodes the pixel data and makes a corrupt screenshot fail before saving.
    await decoder.stats();
  } catch {
    throw new BadRequestException("تصویر باید WebP یا JPEG معتبر و حداکثر ۱۶ مگاپیکسل باشد. فایل دیگری انتخاب کنید.");
  }
}

export async function validateNewProjectImages(images: readonly ({ id: string } | UploadedImage)[] = []) {
  // Sequential decoding bounds peak memory for multi-image requests.
  for (const image of images) if ("data" in image) await validateUploadedImage(image);
}

// Publicly served media must never include the uploader's original EXIF,
// GPS, XMP, IPTC, ICC or other private metadata. Keep the raw input only in
// the user's private review draft for stable request fingerprints and review.
// Sharp strips metadata by default on re-encode; auto-orient before resizing.
export async function sanitizeUploadedImage(image: UploadedImage, purpose: "project" | "avatar" = "project") {
  await validateUploadedImage(image);
  const maxBytes = (purpose === "avatar" ? 256 : 512) * 1024;
  let maxSide = purpose === "avatar" ? 512 : 2048;
  // First try a good-quality image at the target resolution. Tighten quality
  // and dimensions only when the encoded result would exceed existing limits.
  for (const quality of [88, 80, 72, 64, 56, 48]) {
    const decoder = sharp(Buffer.from(image.data), imageOptions)
      .rotate().resize(maxSide, maxSide, { fit: "inside", withoutEnlargement: true });
    const data = await (image.mimeType === "image/jpeg"
      ? decoder.jpeg({ quality, mozjpeg: true })
      : decoder.webp({ quality })).toBuffer();
    if (data.length <= maxBytes) return { data, mimeType: image.mimeType };
    maxSide = Math.max(128, Math.floor(maxSide * .8));
  }
  throw new BadRequestException("تصویر پس از آماده‌سازی بیش از اندازه مجاز است. فایل کوچک‌تری انتخاب کنید.");
}

export async function normalizeProviderAvatar(bytes: Uint8Array) {
  const image = sharp(Buffer.from(bytes), imageOptions);
  const meta = await image.metadata();
  if (!meta.format || !["jpeg", "webp", "png", "gif"].includes(meta.format) || !meta.width || !meta.height ||
      meta.width * meta.height > maxInputPixels) throw new Error("Invalid avatar.");
  const data = await image.rotate().resize(256, 256, { fit: "cover", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  if (data.length > 256 * 1024) throw new Error("Avatar too large.");
  return { avatarData: data, avatarMimeType: "image/webp" };
}
