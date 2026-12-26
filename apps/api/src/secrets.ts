import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { ServiceUnavailableException } from "@nestjs/common";

// Preserve the existing ciphertext format so previously saved integrations remain readable.
const SECRET_VERSION = "v1";
type DerivedKeySource = "auth-code-pepper" | "oauth-cookie-keys";

function dedicatedEncryptionKey() {
  const value = process.env.INTEGRATION_ENCRYPTION_KEY ?? "";
  if (!value) return null;
  if (!/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new ServiceUnavailableException("INTEGRATION_ENCRYPTION_KEY باید در تنظیمات سرور با یک کلید hex سی‌ودوبایتی تنظیم شود.");
  }
  return Buffer.from(value, "hex");
}

function derivedEncryptionKey(source?: DerivedKeySource) {
  const candidates: Array<[DerivedKeySource, string]> = [
    ["auth-code-pepper", process.env.AUTH_CODE_PEPPER ?? ""],
    ["oauth-cookie-keys", process.env.OAUTH_COOKIE_KEYS ?? ""],
  ];
  const selected = source
    ? candidates.find(([candidate]) => candidate === source)
    : candidates.find(([, value]) => Buffer.byteLength(value) >= 32);
  if (!selected || Buffer.byteLength(selected[1]) < 32) {
    throw new ServiceUnavailableException("برای رمزنگاری اتصال‌ها، یک کلید ثابت INTEGRATION_ENCRYPTION_KEY یا secret پایدار AUTH_CODE_PEPPER/OAUTH_COOKIE_KEYS تنظیم کنید.");
  }
  const [selectedSource, root] = selected;
  const key = Buffer.from(hkdfSync("sha256", root, "vhouse", `integration-encryption/${selectedSource}/v1`, 32));
  return { source: selectedSource, key };
}

function encryptionKeyForWrite() {
  const dedicated = dedicatedEncryptionKey();
  if (dedicated) return { version: SECRET_VERSION, key: dedicated };
  const derived = derivedEncryptionKey();
  return { version: `${SECRET_VERSION}-${derived.source}`, key: derived.key };
}

function encryptionKeyForRead(version: string) {
  if (version === SECRET_VERSION) {
    const dedicated = dedicatedEncryptionKey();
    if (!dedicated) throw new ServiceUnavailableException("INTEGRATION_ENCRYPTION_KEY لازم است تا اتصال ذخیره‌شده باز شود.");
    return dedicated;
  }
  if (version === `${SECRET_VERSION}-auth-code-pepper`) return derivedEncryptionKey("auth-code-pepper").key;
  if (version === `${SECRET_VERSION}-oauth-cookie-keys`) return derivedEncryptionKey("oauth-cookie-keys").key;
  throw new Error("Invalid encrypted secret version.");
}

export function secretEncryptionAvailable() {
  try { encryptionKeyForWrite(); return true; }
  catch { return false; }
}

export function encryptSecret(secret: string) {
  const iv = randomBytes(12);
  const { version, key } = encryptionKeyForWrite();
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [version, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptSecret(value: string) {
  try {
    const [version, ivText, tagText, ciphertextText] = value.split(".");
    if (!version || !ivText || !tagText || !ciphertextText) throw new Error("Invalid encrypted secret.");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKeyForRead(version), Buffer.from(ivText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]).toString("utf8");
  } catch (error) {
    if (error instanceof ServiceUnavailableException) throw error;
    throw new ServiceUnavailableException("کلید رمزنگاری اتصال‌ها در دسترس نیست یا با کلید زمان ذخیره یکسان نیست.");
  }
}
