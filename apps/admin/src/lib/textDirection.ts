// Base direction for user-written text using the majority of strong
// characters (UAX #9 bidi classes), matching the public web reader.
const RTL_CHARS = /[\u0590-\u08FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const STRONG_LTR = /\p{L}/u;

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
