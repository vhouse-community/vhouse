import type { Metadata } from "next";
import { SetupsBoard } from "../../components/feature/setups";

export const metadata: Metadata = {
  title: "Setups",
  description: "Share and discover the skill stacks, prompts, and workflows makers use to start new projects.",
};

export default function SetupsPage() {
  return <SetupsBoard />;
}
