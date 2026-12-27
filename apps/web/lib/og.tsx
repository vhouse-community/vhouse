import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CSSProperties, ReactNode } from "react";
import { ImageResponse } from "next/og";
import type { Locale } from "./locale";

/** Shared social preview cards. Satori shapes Persian letters but lays words out left to right, so RTL text is placed word by word. */

export const ogSize = { width: 1200, height: 630 };
const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";
const colors = { canvas: "#090a0c", surface: "#111317", line: "#25282e", ink: "#f4f4f5", muted: "#a0a4ad", lime: "#d5fa62" };

let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 700 }[]> | undefined;
let cyrillicFonts: Promise<{ name: string; data: Buffer; weight: 400 | 700 }[]> | undefined;
function loadFonts(cyrillic: boolean) {
  const file = (name: string) => readFile(join(process.cwd(), "public/fonts", name));
  fonts ??= Promise.all([file("Vazirmatn-Regular.ttf"), file("Vazirmatn-Bold.ttf")])
    .then(([regular, bold]) => [{ name: "Vazirmatn", data: regular, weight: 400 }, { name: "Vazirmatn", data: bold, weight: 700 }]);
  if (!cyrillic) return fonts;
  cyrillicFonts ??= Promise.all([file("DejaVuSans.ttf"), file("DejaVuSans-Bold.ttf")])
    .then(([regular, bold]) => [{ name: "DejaVu Sans", data: regular, weight: 400 }, { name: "DejaVu Sans", data: bold, weight: 700 }]);
  return Promise.all([fonts, cyrillicFonts]).then(([base, cyrillic]) => [...base, ...cyrillic]);
}

const rtlLetter = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
const ltrLetter = /[A-Za-zÀ-ɏ]/;

/** Cuts text at a word boundary so long titles fit their lines. */
export function clamp(text: string, max: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * .6)).trim()}…`;
}

/** Persian runs of text, laid out right to left with wrapping; Latin runs inside keep their own order. */
function Words({ text, rtl = false, style }: { text: string; rtl?: boolean; style?: CSSProperties }) {
  if (!rtlLetter.test(text)) return <div style={{ display: "flex", flexWrap: "wrap", justifyContent: rtl ? "flex-end" : "flex-start", textAlign: rtl ? "right" : "left", ...style }}>{text}</div>;
  const runs: { rtl: boolean; text: string }[] = [];
  for (const word of text.split(" ").filter(Boolean)) {
    const rtl = rtlLetter.test(word);
    const last = runs.at(-1);
    if (!rtl && last && !last.rtl) last.text += ` ${word}`;
    else if (!rtl && !ltrLetter.test(word) && last) last.text += ` ${word}`;
    else runs.push({ rtl, text: word });
  }
  return (
    <div style={{ display: "flex", flexDirection: "row-reverse", flexWrap: "wrap", justifyContent: rtl ? "flex-start" : "flex-end", columnGap: "0.26em", ...style }}>
      {runs.map((run, index) => {
        if (!run.rtl) return <span key={index}>{run.text}</span>;
        // Satori breaks a word at a zero-width non-joiner and at trailing punctuation, then orders the pieces left to right.
        const [, body, tail] = run.text.match(/^(.*?)([.!?:؛،,»«"')(]*)$/u) ?? [, run.text, ""];
        return (
          <span key={index} style={{ display: "flex", flexDirection: "row-reverse" }}>
            {[...body.split("‌"), ...(tail ? [tail] : [])].map((part, i) => <span key={i}>{part}</span>)}
          </span>
        );
      })}
    </div>
  );
}

/** Fetches an image from the API and returns a PNG data URL Satori can draw, sized to cover the box. */
export async function imageData(url: string | undefined, width: number, height: number, fit: "cover" | "inside" = "cover") {
  if (!url) return undefined;
  try {
    const source = url.startsWith("/api/") ? new URL(url.slice(4), apiOrigin) : new URL(url, apiOrigin);
    const response = await fetch(source, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) return undefined;
    const { default: sharp } = await import("sharp");
    const png = await sharp(Buffer.from(await response.arrayBuffer())).resize(width * 2, height * 2, { fit, position: "top" }).png().toBuffer();
    const meta = await sharp(png).metadata();
    return { src: `data:image/png;base64,${png.toString("base64")}`, width: (meta.width ?? width * 2) / 2, height: (meta.height ?? height * 2) / 2 };
  } catch {
    return undefined;
  }
}

/** The light vhouse mark, drawn white for the dark card. */
let brandMark: Promise<string | undefined> | undefined;
function loadBrandMark() {
  brandMark ??= (async () => {
    try {
      const { default: sharp } = await import("sharp");
      const png = await sharp(join(process.cwd(), "public/brand/vhouse-mark-transparent.png")).negate({ alpha: false }).png().toBuffer();
      return `data:image/png;base64,${png.toString("base64")}`;
    } catch {
      return undefined;
    }
  })();
  return brandMark;
}

export const localDigits = (locale: Locale, value: number) => new Intl.NumberFormat(locale === "fa" ? "fa-IR" : locale === "ru" ? "ru-RU" : "en-US").format(value);

function Frame({ locale, mark, children, footer }: { locale: Locale; mark?: string; children: ReactNode; footer: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "52px 64px", fontFamily: "Vazirmatn", color: colors.ink, backgroundColor: colors.canvas, backgroundImage: `radial-gradient(circle at ${locale === "fa" ? "100%" : "0%"} 0%, rgba(213,250,98,.16), transparent 46%), radial-gradient(circle at ${locale === "fa" ? "0%" : "100%"} 100%, rgba(213,250,98,.08), transparent 40%)` }}>
      {children}
      <div style={{ display: "flex", flexDirection: locale === "fa" ? "row-reverse" : "row", justifyContent: "space-between", alignItems: "center", marginTop: "auto", paddingTop: 24, borderTop: `1px solid ${colors.line}`, fontSize: 24, color: colors.muted }}>
        <Brand mark={mark} />
        <span style={{ display: "flex" }}>{footer}</span>
      </div>
    </div>
  );
}

function Brand({ mark }: { mark?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 34, fontWeight: 700, color: colors.ink, letterSpacing: -1 }}>
      {mark && <img src={mark} width={36} height={36} alt="" />}
      vhouse
    </div>
  );
}

/** leading scales Vazirmatn's natural line pitch, which is about 1.56 times the font size. */
type TextStyle = { size: number; bold?: boolean; color: string; width: number; rtl: boolean; cyrillic?: boolean; lines: number; leading?: number; smaller?: number[] };
type TextImage = { src: string; width: number; height: number };

const escapeMarkup = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Renders text with Pango, which shapes Persian, orders mixed runs and wraps lines correctly. Steps down through the smaller sizes, then drops words, until it fits its lines. */
async function textImage(text: string, style: TextStyle): Promise<TextImage | undefined> {
  try {
    const { default: sharp } = await import("sharp");
    const render = async (value: string, size: number) => {
      const family = style.cyrillic ? "DejaVu Sans" : "Vazirmatn";
      const fontFile = style.cyrillic
        ? style.bold ? "DejaVuSans-Bold.ttf" : "DejaVuSans.ttf"
        : style.bold ? "Vazirmatn-Bold.ttf" : "Vazirmatn-Regular.ttf";
      const { data, info } = await sharp({
        text: {
          text: `<span foreground="${style.color}" line_height="${style.leading ?? 1}">${escapeMarkup(value)}</span>`,
          font: `${family}${style.bold ? " Bold" : ""} ${size}`,
          fontfile: join(process.cwd(), "public/fonts", fontFile),
          width: Math.round(style.width * 2),
          align: style.rtl ? "right" : "left",
          wrap: "word",
          rgba: true,
          dpi: 144,
        },
      }).png().toBuffer({ resolveWithObject: true });
      return { src: `data:image/png;base64,${data.toString("base64")}`, width: info.width / 2, height: info.height / 2 };
    };
    // Rendered images are cropped to the ink: one line is about 1.25 times the size, each further line adds the pitch.
    const limit = (size: number) => size * (1.25 + 1.56 * (style.leading ?? 1) * (style.lines - 1));
    const sizes = [style.size, ...(style.smaller ?? [])];
    let words = text.replace(/\s+/g, " ").trim().split(" ");
    let size = sizes[0];
    let image = await render(words.join(" "), size);
    for (const smaller of sizes.slice(1)) {
      if (image.height <= limit(size)) break;
      size = smaller;
      image = await render(words.join(" "), size);
    }
    while (image.height > limit(size) && words.length > 1) {
      words = words.slice(0, -1);
      image = await render(`${words.join(" ").replace(/[\s،,.:;\-–—]+$/u, "")}…`, size);
    }
    return image;
  } catch {
    return undefined;
  }
}

/** One block of text: the Pango image when it rendered, the Satori text otherwise. */
function Text({ image, text, style }: { image?: TextImage; text: string; style: TextStyle }) {
  if (image) {
    return (
      <div style={{ display: "flex", justifyContent: style.rtl ? "flex-end" : "flex-start" }}>
        <img src={image.src} width={image.width} height={image.height} alt="" />
      </div>
    );
  }
  return <Words text={clamp(text, Math.round(style.width / style.size * 1.6 * style.lines))} rtl={style.rtl} style={{ fontFamily: style.cyrillic ? "DejaVu Sans" : "Vazirmatn", fontSize: style.size, fontWeight: style.bold ? 700 : 400, color: style.color, lineHeight: 1.3 }} />;
}

type Picture = Awaited<ReturnType<typeof imageData>>;

/** One card for every page: an eyebrow, the title, a line of detail, pills, and an optional picture on the far side. */
export async function ogCard({ locale, eyebrow, title, subtitle, pills = [], icon, picture, footer }: {
  locale: Locale;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  pills?: { text: string; accent?: boolean }[];
  icon?: Picture;
  picture?: Picture;
  footer: string;
}) {
  const rtl = locale === "fa";
  const cyrillic = locale === "ru";
  const column = ogSize.width - 128 - (picture ? picture.width + 22 + 52 : 0);
  const titleWidth = column - (icon ? 92 + 24 : 0);
  const styles = {
    eyebrow: { size: 26, bold: true, color: colors.lime, width: column, rtl, cyrillic, lines: 1 },
    title: { size: 64, smaller: [54, 46], bold: true, color: colors.ink, width: titleWidth, rtl, cyrillic, lines: 2, leading: .82 },
    subtitle: { size: 28, color: colors.muted, width: column, rtl, cyrillic, lines: picture ? 3 : 2, leading: .92 },
  } satisfies Record<string, TextStyle>;
  const pillStyle = (accent?: boolean): TextStyle => ({ size: 22, bold: true, color: accent ? colors.canvas : colors.ink, width: 420, rtl, cyrillic, lines: 1 });
  const [loadedFonts, mark, eyebrowImage, titleImage, subtitleImage, pillImages] = await Promise.all([
    loadFonts(cyrillic),
    loadBrandMark(),
    eyebrow ? textImage(eyebrow, styles.eyebrow) : undefined,
    textImage(title, styles.title),
    subtitle ? textImage(subtitle, styles.subtitle) : undefined,
    Promise.all(pills.map((pill) => textImage(pill.text, pillStyle(pill.accent)))),
  ]);
  return new ImageResponse(
    (
      <Frame locale={locale} mark={mark} footer={footer}>
        <div style={{ display: "flex", flexDirection: rtl ? "row-reverse" : "row", flex: 1, gap: 52, alignItems: "center", minHeight: 0, paddingBottom: 28 }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "stretch", width: column, gap: 20 }}>
            {eyebrow && <Text image={eyebrowImage} text={eyebrow} style={styles.eyebrow} />}
            <div style={{ display: "flex", flexDirection: rtl ? "row-reverse" : "row", alignItems: "center", gap: 24 }}>
              {icon && <img src={icon.src} width={92} height={92} alt="" style={{ borderRadius: 24, border: `1px solid ${colors.line}`, flexShrink: 0 }} />}
              <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                <Text image={titleImage} text={title} style={styles.title} />
              </div>
            </div>
            {subtitle && <Text image={subtitleImage} text={subtitle} style={styles.subtitle} />}
            {pills.length > 0 && (
              <div style={{ display: "flex", flexDirection: rtl ? "row-reverse" : "row", flexWrap: "wrap", gap: 12, marginTop: 6 }}>
                {pills.map((pill, index) => (
                  <div key={pill.text} style={{ display: "flex", alignItems: "center", height: 48, padding: "0 20px", borderRadius: 999, backgroundColor: pill.accent ? colors.lime : colors.surface, border: `1px solid ${pill.accent ? colors.lime : colors.line}` }}>
                    <Text image={pillImages[index]} text={pill.text} style={pillStyle(pill.accent)} />
                  </div>
                ))}
              </div>
            )}
          </div>
          {picture && (
            <div style={{ display: "flex", flexShrink: 0, padding: 11, borderRadius: 34, backgroundColor: colors.surface, border: `1px solid ${colors.line}`, boxShadow: "0 30px 80px rgba(0,0,0,.55), 0 0 60px rgba(213,250,98,.12)" }}>
              <img src={picture.src} width={picture.width} height={picture.height} alt="" style={{ borderRadius: 24 }} />
            </div>
          )}
        </div>
      </Frame>
    ),
    { ...ogSize, fonts: loadedFonts },
  );
}
