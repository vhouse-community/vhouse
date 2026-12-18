import type { Node } from "@milkdown/kit/prose/model";
import type { Plugin } from "@milkdown/kit/prose/state";
import type { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { textDirection } from "./text-direction";

type ProseMirror = {
  Plugin: typeof Plugin;
  Decoration: typeof Decoration;
  DecorationSet: typeof DecorationSet;
};

function decorate(doc: Node, { Decoration, DecorationSet }: ProseMirror) {
  const decorations: Decoration[] = [];

  // Collect only visible prose, so nested blocks contribute to their list or quote.
  function visit(node: Node, pos: number): string {
    if (node.isText) return node.marks.some(mark => mark.type.name === "inlineCode") ? "" : node.text!;
    if (node.type.name === "code_block") return "";
    let prose = "";
    let dir: "rtl" | "ltr" | "auto" = "auto";
    node.forEach((child, offset) => {
      const start = pos + 1 + offset;
      const text = visit(child, start);
      prose += text;
      if (!child.isBlock) return;

      // Crepe opens its block picker at the caret in a newly inserted paragraph.
      const inserting = child.type.name === "paragraph" && (!child.content.size || text === "/");
      if (!inserting) dir = child.type.name === "code_block" ? "ltr" : textDirection(text) ?? "auto";
      decorations.push(Decoration.node(start, start + child.nodeSize, { dir }, { dir }));
    });
    return prose;
  }

  visit(doc, -1);
  return DecorationSet.create(doc, decorations);
}

export function blogDirection(prose: ProseMirror) {
  return new prose.Plugin<DecorationSet>({
    state: {
      init: (_, state) => decorate(state.doc, prose),
      apply: (tr, previous) => tr.docChanged ? decorate(tr.doc, prose) : previous,
    },
    props: {
      decorations(state) { return this.getState(state); },
    },
  });
}
