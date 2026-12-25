const maxAvatarBytes = 256 * 1024;

export class AvatarPreparationError extends Error {}

export async function prepareAvatar(file: File): Promise<{ data: string; url: string }> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20 * 1024 * 1024) {
    throw new AvatarPreparationError("Choose a PNG, JPEG, or WebP image up to 20 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = objectUrl;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40_000_000) {
      throw new AvatarPreparationError("This image is too large. Choose a smaller one.");
    }
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const sourceX = (image.naturalWidth - side) / 2;
    const sourceY = (image.naturalHeight - side) / 2;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new AvatarPreparationError("Your browser could not prepare this image.");

    for (let target = Math.min(512, side), attempt = 0; attempt < 8 && target >= 1; attempt++, target = Math.floor(target * .75)) {
      canvas.width = target;
      canvas.height = target;
      context.drawImage(image, sourceX, sourceY, side, side, 0, 0, target, target);
      const webp = canvas.toDataURL("image/webp", .85);
      const url = webp.startsWith("data:image/webp;") ? webp : canvas.toDataURL("image/jpeg", .82);
      const data = url.split(",")[1];
      if (data && data.length <= Math.floor(maxAvatarBytes / 3) * 4) return { data, url };
    }
    throw new AvatarPreparationError("This image is still too large. Choose a smaller one.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
