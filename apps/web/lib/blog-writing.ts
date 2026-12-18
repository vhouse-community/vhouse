// Read at request time so the writer can be disabled without rebuilding the site.
export function blogWritingEnabled() {
  return process.env.BLOG_SUBMISSIONS_ENABLED === "true";
}
