import type { ProductEvent } from "./product-events";

type Hit = { event: ProductEvent | "session_start"; surface?: string };
type Step = { events: Hit["event"][]; surface?: string };

// Ordered, indirect steps for a single session. GA4 supplies session_start automatically.
export const funnels = {
  acquisition: [
    { events: ["session_start"] },
    { events: ["project_view"] },
    { events: ["project_vote", "project_save", "project_share", "project_website_click", "comment_created", "builder_follow"] },
    { events: ["sign_up"] },
  ],
  publication: [
    { events: ["session_start"] },
    { events: ["project_submit_start"] },
    { events: ["project_submit_complete"] },
    { events: ["project_publish"] },
  ],
  testing: [
    { events: ["test_request_view"] },
    { events: ["test_demo_opened"] },
    { events: ["test_feedback_submitted"] },
  ],
  discovery: [
    { events: ["explore_open"] },
    { events: ["explore_three"] },
    { events: ["project_vote", "project_save"], surface: "explore" },
    { events: ["project_view"] },
  ],
} satisfies Record<string, Step[]>;

export function completedSteps(name: keyof typeof funnels, session: Hit[]) {
  const steps: Step[] = funnels[name];
  let completed = 0;
  for (const hit of session) {
    const step = steps[completed];
    if (!step) break;
    if (step.events.includes(hit.event) && (!step.surface || hit.surface === step.surface)) completed++;
  }
  return completed;
}
