import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { parse, type DefaultTreeAdapterTypes } from "parse5";
import { resolvePushAddress as resolvePublicAddress } from "./web-push-transport";

const maxBytes = 128 * 1024;
const redirects = new Set([301, 302, 303, 307, 308]);

export function projectPreviewUrl(value: string) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port ||
      !url.hostname.includes(".") || isIP(url.hostname) || /\.(?:localhost|local|internal|onion|test|invalid|example|home\.arpa)\.?$/i.test(url.hostname)) {
    throw new Error("Unsupported public URL");
  }
  url.hash = "";
  return url;
}

export function projectMetadata(html: string, page: URL) {
  const document = parse(html, { scriptingEnabled: false });
  const root = document.childNodes.find(node => node.nodeName === "html") as DefaultTreeAdapterTypes.Element | undefined;
  const head = root?.childNodes.find(node => node.nodeName === "head") as DefaultTreeAdapterTypes.Element | undefined;
  const values = new Map<string, string>();
  let pageTitle = "";
  for (const node of head?.childNodes ?? []) {
    if (!("tagName" in node)) continue;
    if (node.tagName === "title") {
      pageTitle = node.childNodes.flatMap(child => "value" in child ? [child.value] : []).join("");
    } else if (node.tagName === "meta") {
      const key = node.attrs.find(({ name }) => name === "property")?.value ??
        node.attrs.find(({ name }) => name === "name")?.value;
      const content = node.attrs.find(({ name }) => name === "content")?.value;
      if (key && content && !values.has(key.toLowerCase())) values.set(key.toLowerCase(), content);
    }
  }
  const clean = (text: string, length: number) => text.replace(/\s+/g, " ").trim().slice(0, length).trimEnd();
  const description = values.get("og:description") || values.get("description") || "";
  const image = values.get("og:image") || values.get("twitter:image");
  let imageUrl: string | undefined;
  if (image && image.length <= 2048) {
    try { imageUrl = projectPreviewUrl(new URL(image, page).href).href; }
    catch { /* An unsupported image does not affect the text suggestions. */ }
  }
  return {
    name: clean(values.get("og:title") || pageTitle, 80),
    tagline: clean(description, 160),
    description: clean(description, 4000),
    imageUrl,
  };
}

function getPage(url: URL, address: string, family: number, signal: AbortSignal) {
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise<{ location: string } | { html: string }>((resolve, reject) => {
    // Resolve once and connect only to that address. Node retains the original
    // hostname for HTTP Host, SNI and TLS certificate verification.
    const request = send(url, {
      method: "GET", agent: false, signal, family,
      lookup: (_host, _options, callback) => callback(null, address, family),
      headers: { Accept: "text/html", "Accept-Encoding": "identity", "User-Agent": "vhouse-link-preview/1.0" },
    }, response => {
      response.on("error", reject);
      if (redirects.has(response.statusCode ?? 0) && response.headers.location) {
        resolve({ location: response.headers.location });
        response.destroy();
        return;
      }
      if (response.statusCode !== 200 || !/^text\/html(?:;|$)/i.test(response.headers["content-type"] ?? "") ||
          !["", "identity"].includes(response.headers["content-encoding"] ?? "")) {
        reject(new Error("HTML unavailable"));
        response.destroy();
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        if (size + chunk.length >= maxBytes) {
          chunks.push(chunk.subarray(0, maxBytes - size));
          resolve({ html: Buffer.concat(chunks).toString("utf8") });
          response.destroy();
          return;
        }
        chunks.push(chunk);
        size += chunk.length;
      });
      response.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8") }));
    });
    request.on("error", reject);
    request.end();
  });
}

let inFlight = 0;

export async function inspectProjectLink(value: string) {
  if (inFlight >= 8) throw new Error("Previews busy");
  inFlight++;
  try {
    let url = projectPreviewUrl(value);
    const signal = AbortSignal.timeout(6000);
    for (let hop = 0; hop <= 3; hop++) {
      const address = await resolvePublicAddress(url.hostname);
      signal.throwIfAborted();
      const page = await getPage(url, address.address, address.family, signal);
      if ("html" in page) return projectMetadata(page.html, url);
      const next = projectPreviewUrl(new URL(page.location, url).href);
      if (url.protocol === "https:" && next.protocol !== "https:") throw new Error("Insecure redirect");
      url = next;
    }
    throw new Error("Too many redirects");
  } finally { inFlight--; }
}
