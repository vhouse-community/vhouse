import type { Metadata } from "next";
import { SetupComposer } from "../../../components/feature/setups";

export const metadata: Metadata = { title: "Share a setup" };

export default function NewSetupPage() {
  return <SetupComposer />;
}
