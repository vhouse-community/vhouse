import { redirect } from "next/navigation";

export default async function HelpRedirect({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams({ tab: "help" });
  for (const [key, value] of Object.entries(await searchParams)) {
    if (key === "tab") continue;
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  }
  redirect(`/community?${query}`);
}
