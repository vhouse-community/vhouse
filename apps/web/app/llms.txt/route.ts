import { llmsText } from "../../lib/llms";

export const dynamic = "force-dynamic";

export function GET() {
  return llmsText(false);
}
