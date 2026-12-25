import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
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


/** Separate small capacity pool for large original-photo decodes. */
export function createProfilePhotoGate(capacity = 2) {
  let active = 0;
  return async function run<T>(work: () => Promise<T>): Promise<T> {
    if (active >= capacity) throw new ServiceUnavailableException("Photo conversion is busy. Wait a moment and try again.");
    active++;
    try { return await work(); }
    finally { active--; }
  };
}
const profilePhotoGate = createProfilePhotoGate();

// Source conversion is separate from the canonical JPEG/WebP upload contract.
// Only static raster decoders are reached; no SVG/PDF/vector or external URLs.
export async function normalizeProfilePhoto(bytes: Buffer): Promise<Buffer> {
  const maximum = 3 * 1024 * 1024;
  const pixels = 40_000_000;
  const isTiff = (bytes[0] === 0x49 && bytes[1] === 0x49 && [0x2a, 0x2b].includes(bytes[2]) && bytes[3] === 0) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0 && [0x2a, 0x2b].includes(bytes[3]));
  const brands: string[] = [];
  if (bytes.length >= 16 && bytes.toString("latin1", 4, 8) === "ftyp") {
    brands.push(bytes.toString("latin1", 8, 12));
    for (let position = 16, end = Math.min(bytes.length, bytes.readUInt32BE(0), 256); position + 4 <= end; position += 4) {
      brands.push(bytes.toString("latin1", position, position + 4));
    }
  }
  const isAvif = brands.some(brand => /^(avif|avis)$/.test(brand));
  const isHeif = isAvif || brands.some(brand => /^(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)$/.test(brand));
  if (!bytes.length || bytes.length > maximum) throw new BadRequestException("For private server conversion, choose a photo up to 3 MB or convert it to JPEG or PNG first.");
  if (!isTiff && !isHeif) throw new BadRequestException("This photo format could not be opened. Convert it to JPEG or PNG and try again.");
  return profilePhotoGate(async () => {
    const deadline = Date.now() + 10_000;
    try {
      const decoder = sharp(bytes, { failOn: "warning", limitInputPixels: pixels, pages: 1 });
      const metadata = await decoder.metadata();
      if (!metadata.width || !metadata.height || metadata.width * (metadata.pageHeight ?? metadata.height) > pixels ||
        metadata.format !== (isTiff ? "tiff" : "heif")) throw new Error("Invalid source.");
      // Sharp applies EXIF orientation, uses the first page, and strips metadata.
      const side = Math.min(512, metadata.width, metadata.pageHeight ?? metadata.height);
      for (const quality of [88, 76, 64]) {
        const seconds = Math.ceil((deadline - Date.now()) / 1000);
        if (seconds <= 0) throw new Error("Photo decode timeout");
        const data = await decoder.clone().timeout({ seconds }).rotate().resize(side, side, { fit: "cover", withoutEnlargement: true }).webp({ quality }).toBuffer();
        if (data.length <= 256 * 1024) return data;
      }
    } catch (error) {
      if (Date.now() >= deadline || (error instanceof Error && /timeout|timed? out|time limit/i.test(error.message))) {
        throw new ServiceUnavailableException("Photo conversion took too long. Try again or export it as JPEG or PNG.");
      }
      // Unsupported HEIC compression or corrupt files must not become an upload.
    }
    throw new BadRequestException(isHeif && !isAvif
      ? "This HEIC/HEIF photo could not be decoded. Export it as JPEG or PNG and try again."
      : "This photo format could not be opened. Convert it to JPEG or PNG and try again.");
  });
}
