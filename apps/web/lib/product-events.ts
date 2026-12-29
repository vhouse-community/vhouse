export type ProductEvent = "vibe_invite_copy" | "vibe_telegram_click" | "vibe_comment_posted" | "vibe_feedback_open" | "vibe_telegram_dismiss" | "vibe_project_open" | "vibe_withdraw" | "vibe_replace" | "vibe_banner_click" | "vibe_view" | "vibe_entry" | "vibe_vote" | "vibe_share" | "vibe_enter_click" | "sign_up" | "login" | "project_view" | "project_vote" | "project_save"
  | "project_share" | "project_website_click" | "project_submit_start" | "project_submit_complete"
  | "project_publish" | "explore_project_open" | "explore_test_open" | "explore_feedback_open"
  | "iran_directory_action"
  | "explore_swipe" | "explore_open" | "explore_three" | "comment_created"
  | "test_request_created" | "test_feedback_submitted" | "test_feedback_marked_helpful"
  | "test_demo_opened" | "test_request_view" | "owner_reply_posted" | "launch_kit_copy"
  | "launch_import_apply" | "project_badge_copy" | "project_badge_arrival"
  | "project_follow" | "weekly_recap_action"
  | "builder_follow" | "pwa_install" | "project_preview" | "feedback_request";

// Queue the same gtag commands in development so tests can inspect them without loading Google.
export function track(event: ProductEvent, params: {
  project_id?: string; method?: string; position?: number; surface?: string;
} = {}) {
  if (typeof window === "undefined") return;
  const target = window as Window & { dataLayer?: unknown[] };
  function enqueue(..._args: unknown[]) {
    (target.dataLayer ??= []).push(arguments);
  }
  try { enqueue("event", event, params); }
  catch { /* Analytics must never interrupt a successful action. */ }
}
