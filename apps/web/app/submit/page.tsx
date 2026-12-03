import type { Metadata } from "next";
import { Submit } from "../../components/feature/forms";

export const metadata: Metadata = { title: "List a product" };

export default async function SubmitPage({ searchParams }: { searchParams: Promise<{ edit?: string | string[] }> }) {
  const { edit } = await searchParams;
  return <Submit edit={typeof edit === "string" ? edit : ""} />;
}
