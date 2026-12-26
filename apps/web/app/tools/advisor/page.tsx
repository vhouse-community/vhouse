import { sectionMetadata } from "../../../lib/seo";
import type { Metadata } from "next";
import { getLocale } from "../../../lib/locale-server";
import { ToolAdvisor } from "../../../components/feature/tool-advisor";

export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(await getLocale(), "/tools/advisor");
}

export default function ToolAdvisorPage() {
  return <ToolAdvisor />;
}
