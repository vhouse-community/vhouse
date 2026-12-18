import assert from "node:assert/strict";
import { test } from "node:test";

test("blog direction is removable without changing the document or selection", async () => {
  const { Schema } = await import("@milkdown/kit/prose/model");
  const { EditorState, Plugin } = await import("@milkdown/kit/prose/state");
  const { Decoration, DecorationSet } = await import("@milkdown/kit/prose/view");
  const { blogDirection } = await import("../apps/web/lib/blog-direction");
  const schema = new Schema({ nodes: {
    doc: { content: "paragraph+" }, paragraph: { content: "text*" }, text: {},
  } });
  const doc = schema.node("doc", null, ["سلام", "Hello", "123", "Hi تو", ""].map(text =>
    schema.node("paragraph", null, text ? schema.text(text) : undefined)));
  const base = EditorState.create({ doc });
  const plugin = blogDirection({ Plugin, Decoration, DecorationSet });
  const withDirection = base.reconfigure({ plugins: [plugin] });
  const decorations = plugin.getState(withDirection)!;
  assert.deepEqual(decorations.find().map(d => d.spec.dir), ["rtl", "ltr", "auto", "auto", "auto"]);
  const removed = withDirection.reconfigure({ plugins: [] });
  assert.equal(plugin.getState(removed), undefined);
  assert.equal(removed.doc, base.doc);
  assert.equal(removed.selection, base.selection);
});
