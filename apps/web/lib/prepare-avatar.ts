import { ApiError, api } from "./api";

const maxAvatarBytes = 256 * 1024;
const maxSourceBytes = 20 * 1024 * 1024;
const maxPixels = 64_000_000;
const maxConversionBytes = 3 * 1024 * 1024;
const conversionTimeoutMs = 15_000;
export const avatarAccept = ".jpg,.jpeg,.jpe,.jfif,.png,.apng,.webp,.gif,.avif,.avifs,.bmp,.ico,.tif,.tiff,.heic,.heif,.heics,.heifs,.jxl,.jp2,.j2k,.j2c,image/jpeg,image/png,image/apng,image/webp,image/gif,image/avif,image/avif-sequence,image/bmp,image/x-icon,image/vnd.microsoft.icon,image/tiff,image/heic,image/heif,image/heic-sequence,image/heif-sequence,image/jxl,image/jp2";
export const avatarProcessingHint = "Photos are cropped to a centered square and compressed to at most 512 px for your profile. Keep the original file.";
export const avatarFormatsHint = "JPEG, PNG, WebP, GIF, AVIF, BMP, ICO, TIFF, HEIC/HEIF, JPEG XL or JPEG 2000 (when your device supports the format). Up to 20 MB; animations import as a still. Some formats need private server conversion (up to 3 MB).";

export class AvatarPreparationError extends Error {}

async function photoStep<T>(work: Promise<T>, disposeLate?: (value: T) => void): Promise<T> {
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work.then(value => { if (expired) disposeLate?.(value); return value; }),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          expired = true;
          reject(new AvatarPreparationError("Preparing this photo took too long. Try a smaller photo or export it as JPEG or PNG."));
        }, 15_000);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

type Raster = { mime: string; pixels?: number; serverConversion?: boolean };

/** Trust file contents, not extensions or OS-provided MIME (which can be empty). */
export function avatarRaster(header: Uint8Array): Raster | undefined {
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const text = (start: number, end: number) => String.fromCharCode(...header.subarray(start, end));
  const at = (index: number, ...bytes: number[]) => bytes.every((byte, offset) => header[index + offset] === byte);
  if (at(0, 0xff, 0xd8, 0xff)) {
    // Inspect JPEG SOF dimensions before asking an image decoder to allocate.
    let position = 2;
    while (position + 4 <= header.length) {
      if (header[position++] !== 0xff) break;
      while (header[position] === 0xff) position++;
      const marker = header[position++];
      if (marker === 0xda || marker === 0xd9 || position + 2 > header.length) break;
      const length = view.getUint16(position);
      if (length < 2 || position + length > header.length) break;
      if ((marker >= 0xc0 && marker <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 7) {
        return { mime: "image/jpeg", pixels: view.getUint16(position + 3) * view.getUint16(position + 5) };
      }
      position += length;
    }
    return { mime: "image/jpeg" };
  }
  if (at(0, 137, 80, 78, 71, 13, 10, 26, 10) && header.length >= 24) return { mime: "image/png", pixels: view.getUint32(16) * view.getUint32(20) };
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") {
    const chunk = text(12, 16);
    if (chunk === "VP8X" && header.length >= 30) {
      const dim = (p: number) => 1 + header[p] + header[p + 1] * 256 + header[p + 2] * 65536;
      return { mime: "image/webp", pixels: dim(24) * dim(27) };
    }
    if (chunk === "VP8L" && header.length >= 25 && header[20] === 0x2f) {
      const bits = view.getUint32(21, true);
      return { mime: "image/webp", pixels: ((bits & 0x3fff) + 1) * (((bits >>> 14) & 0x3fff) + 1) };
    }
    if (chunk === "VP8 " && header.length >= 30 && at(23, 0x9d, 0x01, 0x2a)) {
      return { mime: "image/webp", pixels: (view.getUint16(26, true) & 0x3fff) * (view.getUint16(28, true) & 0x3fff) };
    }
    return { mime: "image/webp" };
  }
  if (["GIF87a", "GIF89a"].includes(text(0, 6)) && header.length >= 10) return { mime: "image/gif", pixels: view.getUint16(6, true) * view.getUint16(8, true) };
  if (text(0, 2) === "BM" && header.length >= 26) {
    const core = view.getUint32(14, true) === 12;
    return { mime: "image/bmp", pixels: core ? view.getUint16(18, true) * view.getUint16(20, true) : Math.abs(view.getInt32(18, true) * view.getInt32(22, true)) };
  }
  if (at(0, 0, 0, 1, 0)) return { mime: "image/x-icon" };
  if (at(0, 0xff, 0x0a) || at(0, 0, 0, 0, 12, 0x4a, 0x58, 0x4c, 0x20, 13, 10, 0x87, 10)) return { mime: "image/jxl" };
  if (at(0, 0xff, 0x4f, 0xff, 0x51) || at(0, 0, 0, 0, 12, 0x6a, 0x50, 0x20, 0x20, 13, 10, 0x87, 10)) return { mime: "image/jp2" };
  if (at(0, 0x49, 0x49, 0x2a, 0) || at(0, 0x4d, 0x4d, 0, 0x2a) || at(0, 0x49, 0x49, 0x2b, 0) || at(0, 0x4d, 0x4d, 0, 0x2b)) return { mime: "image/tiff", serverConversion: true };
  if (text(4, 8) === "ftyp") {
    const brands = [text(8, 12)];
    const end = Math.min(header.length, view.getUint32(0), 256);
    for (let position = 16; position + 4 <= end; position += 4) brands.push(text(position, position + 4));
    if (brands.some(brand => ["avif", "avis"].includes(brand))) return { mime: "image/avif", serverConversion: true };
    if (brands.some(brand => ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"].includes(brand))) return { mime: "image/heic", serverConversion: true };
    if (brands.some(brand => ["mif1", "msf1"].includes(brand))) return { mime: "image/heif", serverConversion: true };
  }
}

async function serverConvert(file: File) {
  if (file.size > maxConversionBytes) throw new AvatarPreparationError("For private server conversion, choose a photo up to 3 MB or convert it to JPEG or PNG first.");
  // FileReader avoids large spread operations or a browser-dependent encoder.
  const data = await photoStep(new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new AvatarPreparationError("Could not open this image."));
    reader.readAsDataURL(file);
  }));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), conversionTimeoutMs);
  try {
    const photo = await api<{data:string}>("/auth/me/avatar/prepare", { method: "POST", body: JSON.stringify({ data }), signal: controller.signal });
    return { data: photo.data, url: "data:image/webp;base64," + photo.data };
  } catch (error) {
    if (controller.signal.aborted) throw new AvatarPreparationError("Photo conversion took too long. Try again or export it as JPEG or PNG.");
    throw new AvatarPreparationError(error instanceof ApiError ? error.message : "Photo conversion failed. Check your connection or export the photo as JPEG or PNG.");
  } finally { clearTimeout(timer); }
}

export async function prepareAvatar(file: File): Promise<{ data: string; url: string }> {
  if (!file.size || file.size > maxSourceBytes) throw new AvatarPreparationError("Choose a photo up to 20 MB.");
  const headerBytes = Math.min(file.size, 256 * 1024);
  let format = avatarRaster(new Uint8Array(await photoStep(file.slice(0, headerBytes).arrayBuffer())));
  // A JPEG with unusually large metadata may place its SOF after the initial
  // header slice. Read the rest only then, still within the 20 MB file cap.
  if (format?.mime === "image/jpeg" && format.pixels === undefined && headerBytes < file.size) {
    format = avatarRaster(new Uint8Array(await photoStep(file.arrayBuffer())));
  }
  if (!format) throw new AvatarPreparationError("This photo format is not supported. Convert it to JPEG or PNG and try again.");
  if (format.mime === "image/jpeg" && format.pixels === undefined) throw new AvatarPreparationError("This photo format could not be opened. Convert it to JPEG or PNG and try again.");
  if (format.pixels !== undefined && (!format.pixels || format.pixels > maxPixels)) throw new AvatarPreparationError("This image is too large. Choose a smaller one.");

  const blob = new Blob([file], { type: format.mime });
  let bitmap: ImageBitmap | undefined;
  let objectUrl: string | undefined;
  try {
    let source: CanvasImageSource;
    let width: number, height: number;
    try {
      // Decodes the default/first animation frame and applies EXIF orientation.
      bitmap = await photoStep(createImageBitmap(blob, { imageOrientation: "from-image" }), value => value.close());
      source = bitmap;
      width = bitmap.width; height = bitmap.height;
    } catch (error) {
      if (error instanceof AvatarPreparationError) throw error;
      // Some browsers can display photos that ImageBitmap cannot decode.
      objectUrl = URL.createObjectURL(blob);
      const image = new window.Image();
      image.src = objectUrl;
      try { await photoStep(image.decode()); }
      catch (error) {
        if (error instanceof AvatarPreparationError) throw error;
        if (format.serverConversion) return await serverConvert(file);
        throw new AvatarPreparationError("This photo format could not be opened. Convert it to JPEG or PNG and try again.");
      }
      source = image; width = image.naturalWidth; height = image.naturalHeight;
    }
    if (!width || !height || width * height > maxPixels) throw new AvatarPreparationError("This image is too large. Choose a smaller one.");
    const side = Math.min(width, height);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new AvatarPreparationError("Your browser could not prepare this image.");
    // Crop to a central square at the original orientation; only shrink if
    // necessary, and re-encode to a safe static image with no source metadata.
    for (let target = Math.min(512, side), attempt = 0; attempt < 8 && target >= 1; attempt++, target = Math.floor(target * .75)) {
      canvas.width = target;
      canvas.height = target;
      context.drawImage(source, (width-side)/2, (height-side)/2, side, side, 0, 0, target, target);
      const webp = canvas.toDataURL("image/webp", .88);
      const url = webp.startsWith("data:image/webp;") ? webp : canvas.toDataURL("image/jpeg", .85);
      const data = url.split(",")[1];
      if (data && data.length <= Math.ceil(maxAvatarBytes / 3) * 4 &&
          Math.floor(data.length * 3 / 4) - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0) <= maxAvatarBytes) return { data, url };
    }
    throw new AvatarPreparationError("This image is still too large. Choose a smaller one.");
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
