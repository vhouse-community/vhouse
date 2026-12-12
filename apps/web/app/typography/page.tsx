import type { Metadata } from "next";
import { FontLab } from "./font-lab";
import "@fontsource-variable/estedad";
import "@fontsource-variable/noto-sans-arabic";
import "@fontsource-variable/readex-pro";
import "@fontsource-variable/alexandria";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/geist";
import "@fontsource-variable/manrope";
import "@fontsource-variable/figtree";

// An internal tool for choosing the next type pairing. Fonts load only on this route.
export const metadata: Metadata = { title: "Typography lab", robots: { index: false, follow: false } };

export default function TypographyPage() {
  return <FontLab />;
}
