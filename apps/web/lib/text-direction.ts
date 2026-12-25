// Base direction for user-written text. Uses the majority of strong
// characters (UAX #9 bidi classes) instead of only the first one, so a
// Persian sentence that starts with a Latin brand name ("JamJoys ...")
// still reads right-to-left, while an English sentence stays left-to-right.
const RTL_CHARS = /[\u0590-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const STRONG_LTR = /\p{L}/u;
const CYRILLIC = /\p{Script=Cyrillic}/u;

export function textDirection(text?: string | null): "rtl" | "ltr" | undefined {
  if (!text) return undefined;
  let rtl = 0;
  let ltr = 0;
  for (const char of text) {
    if (RTL_CHARS.test(char)) rtl++;
    else if (STRONG_LTR.test(char)) ltr++;
  }
  if (rtl === ltr) return undefined;
  return rtl > ltr ? "rtl" : "ltr";
}

export function textLanguage(text?: string | null): "fa" | "en" | "ru" | undefined {
  if (!text) return undefined;
  let rtl = 0;
  let cyrillic = 0;
  let latin = 0;
  for (const char of text) {
    if (RTL_CHARS.test(char)) rtl++;
    else if (CYRILLIC.test(char)) cyrillic++;
    else if (STRONG_LTR.test(char)) latin++;
  }
  if (rtl === 0 && cyrillic === 0 && latin === 0) return undefined;
  if (rtl >= cyrillic && rtl >= latin) return "fa";
  return cyrillic > latin ? "ru" : "en";
}
