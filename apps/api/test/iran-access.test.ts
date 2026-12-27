import assert from "node:assert/strict";
import { test } from "node:test";
import { findIranReview, iranAccessReviews, publicIranReview } from "../src/iran-access";

test("Iran reviews apply only to the same product on an official host", () => {
  assert.equal(findIranReview({ name: "  claude ai ", website: "https://claude.ai/chat" })?.name, "Claude");
  assert.equal(findIranReview({ name: "Claude Code", website: "https://example.test/claude" }), null);
  assert.equal(findIranReview({ name: "OpenAI Sora", website: "https://openai.com/sora" }), null);
});

test("Iran reviews become stale after 90 days and provider docs cannot verify a connection", () => {
  const review = iranAccessReviews.find(({ name }) => name === "Ollama")!;
  const checkedAt = Date.parse(review.checkedAt);
  const expiry = checkedAt + 90 * 86_400_000;
  assert.equal(publicIranReview(review, expiry - 1).status, "offline");
  assert.equal(publicIranReview(review, expiry).status, "stale");
  assert.equal(publicIranReview({ ...review, status: "verified" }, checkedAt).status, "unknown");
  assert.equal(publicIranReview({ ...review, basis: "connection", status: "verified" }, checkedAt).status, "verified");
});
