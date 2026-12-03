import { getTranslator } from "../../../../lib/locale-server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SetupExampleDetail } from "../../../../components/feature/setups";
import { setupExamples } from "../../../../lib/setup-examples";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return setupExamples.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslator();
  const slug = (await params).slug;
  const setup = setupExamples.find((entry) => entry.slug === slug);
  return setup ? { title: t(setup.title), description: t(setup.summary) } : {};
}

export default async function ExamplePage({ params }: Props) {
  const { slug } = await params;
  const setup = setupExamples.find((entry) => entry.slug === slug);
  if (!setup) notFound();
  return <SetupExampleDetail example={setup} />;
}
