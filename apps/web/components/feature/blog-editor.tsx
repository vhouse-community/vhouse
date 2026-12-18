import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Milkdown, MilkdownProvider, useEditor } from "@milkdown/react";
import { Crepe } from "@milkdown/crepe";
import { setCodeMirrorTheme } from "@milkdown/crepe/feature/code-mirror";
import { oneDark } from "@codemirror/theme-one-dark";
import {
  editorStateOptionsCtx, editorViewCtx, editorViewOptionsCtx, parserCtx, serializerCtx,
} from "@milkdown/kit/core";
import { hardbreakSchema, inlineCodeAttr, paragraphSchema, remarkPreserveEmptyLinePlugin } from "@milkdown/kit/preset/commonmark";
import { blockServiceInstance } from "@milkdown/kit/plugin/block";
import { Plugin, Selection } from "@milkdown/kit/prose/state";
import { closeHistory } from "@milkdown/kit/prose/history";
import type { Node } from "@milkdown/kit/prose/model";
import { Decoration, DecorationSet, type EditorView as ProseView } from "@milkdown/kit/prose/view";
import { $prose, getMarkdown } from "@milkdown/kit/utils";
import { parseBlogMarkdown, prepareBlog, safeBlogImageUrl, safeUrl } from "../../lib/blog-markdown";
import {
  externalMarkdownImages, importableMarkdown, looksLikeMarkdown, maxMarkdownFileBytes,
  maxMarkdownLength, readUtf8Markdown, rewriteMarkdownImages,
} from "../../lib/blog-import";
import { blogDirection } from "../../lib/blog-direction";
import { useTranslator } from "../ui/locale-provider";
import styles from "./blogs.module.css";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/classic.css";

function allowedDocument(doc: Node) {
  let allowed = true;
  doc.descendants(node => {
    const type = node.type.name;
    const imageSrc = node.attrs.src;
    if (["image", "image-block"].includes(type) && imageSrc && !safeBlogImageUrl(imageSrc)) allowed = false;
    if (type === "html" ||
        (type === "heading" && (node.attrs.level < 1 || node.attrs.level > 6)) ||
        node.marks.some(mark => mark.type.name === "link" && !safeUrl(mark.attrs.href))) allowed = false;
    return allowed;
  });
  return allowed;
}

function moveBlock(view: ProseView, direction: -1 | 1) {
  const { doc, selection, tr } = view.state;
  const index = selection.$from.index(0);
  const block = doc.maybeChild(index);
  const adjacent = doc.maybeChild(index + direction);
  if (!block || !adjacent || view.composing) return;
  const start = selection.$from.depth ? selection.$from.before(1) : selection.from;
  const end = start + block.nodeSize;
  if (selection.to > end) return;

  // Move the neighbor around the selection so ProseMirror maps the caret with its block.
  if (direction < 0) tr.delete(start - adjacent.nodeSize, start).insert(end - adjacent.nodeSize, adjacent);
  else tr.delete(end, end + adjacent.nodeSize).insert(start, adjacent);
  view.dispatch(closeHistory(tr).scrollIntoView());
  view.dispatch(closeHistory(view.state.tr));
  view.focus();
}

function insertMarkdown(
  view: ProseView,
  ctx: import("@milkdown/kit/ctx").Ctx,
  source: string,
  startingDoc: Node,
  startingSelection: Selection,
) {
  if (!importableMarkdown(source) || !view.state.doc.eq(startingDoc) || !view.state.selection.eq(startingSelection)) return false;
  try {
    const parsed = ctx.get(parserCtx)(source);
    const transaction = view.state.tr.replaceSelection(parsed.slice(0));
    if (!allowedDocument(transaction.doc) || !importableMarkdown(ctx.get(serializerCtx)(transaction.doc))) return false;
    view.dispatch(transaction.scrollIntoView());
  } catch {
    return false;
  }
  view.focus();
  return true;
}

export type BlogSession = { doc?: unknown; selection: unknown; focused: boolean };

type PendingImport = {
  source: string;
  startingDoc: Node;
  view: import("@milkdown/kit/prose/view").EditorView;
  selection: Selection;
  imageUrls: string[];
};

type EditorImage = { node: Node; pos: number };

function documentImages(doc: Node) {
  const images: EditorImage[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "image-block" || node.type.name === "image") images.push({ node, pos });
  });
  return images;
}

type Props = {
  source: string;
  onImagesPending: (pending: boolean) => void;
  onChange: (value: string) => void;
  session?: BlogSession;
  onReady: (snapshot: (dirty: boolean, focused: boolean) => BlogSession) => void;
  onFailure: () => void;
};

function codeTheme() {
  return document.documentElement.dataset.theme === "light" ? [] : oneDark;
}

function EditorView({ source, session, onChange, onReady, onFailure, onImagesPending }: Props) {
  const t = useTranslator();
  const fileInput = useRef<HTMLInputElement>(null);
  const imageCopiesInput = useRef<HTMLInputElement>(null);
  const plainPaste = useRef(false);
  const [importMessage, setImportMessage] = useState("");
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const activeImport = useRef<PendingImport | null>(null);
  const [images, setImages] = useState<EditorImage[]>([]);
  const [uploads, setUploads] = useState(0);
  const missingImage = images.some(({ node }) => !node.attrs.src);
  useEffect(() => {
    onImagesPending(uploads > 0 || !!pendingImport || missingImage);
  }, [uploads, pendingImport, missingImage, onImagesPending]);
  const { loading, get } = useEditor(root => {
    const crepe = new Crepe({
      root,
      defaultValue: source,
      preserveSource: true,
      features: { [Crepe.Feature.Latex]: false },
      featureConfigs: {
        // The virtual cursor inserts a sibling before the first block, confusing
        // ProseMirror's RTL boundary check when deleting text in that block.
        [Crepe.Feature.Cursor]: { virtual: false },
        [Crepe.Feature.ImageBlock]: {
          inlineConfirmButton: t("Apply image"),
          inlineUploadButton: t("Upload image"),
          inlineUploadPlaceholderText: t("Upload a local image"),
          blockConfirmButton: t("Apply image"),
          blockCaptionPlaceholderText: t("Image caption"),
          blockUploadButton: t("Upload image"),
          blockUploadPlaceholderText: t("Upload a local image"),
          onUpload: uploadImage,
          proxyDomURL: value => safeBlogImageUrl(value) ?? "/api/blog-images/invalid",
          onImageLoadError: () => setImportMessage(t("This image is unavailable.")),
        },
        [Crepe.Feature.Toolbar]: {
          boldLabel: t("Bold"),
          codeLabel: t("Inline code"),
          italicLabel: t("Italic"),
          linkLabel: t("Link"),
          strikethroughLabel: t("Strikethrough"),
        },
        [Crepe.Feature.LinkTooltip]: {
          editButton: t("Edit link"),
          removeButton: t("Remove link"),
          confirmButton: t("Apply link"),
          inputPlaceholder: t("Paste link…"),
          onCopyLink: link => { void navigator.clipboard?.writeText(link); },
        },
        [Crepe.Feature.BlockEdit]: {
          blockHandle: {
            getOffset: () => 6,
            getPlacement: ({ active }) => active.el.matches(":dir(rtl)") ? "right-start" : "left-start",
          },
          slashMenu: {
            middleware: [{
              name: "alignToCaret",
              fn({ rects: { reference, floating } }) {
                // Open into the writing column regardless of the interface language.
                const width = root.clientWidth;
                if (width < floating.width * 2) return {};
                return { x: reference.x > width / 2 ? reference.x - floating.width : reference.x };
              },
            }],
          },
          textGroup: {
            label: t("Text"),
            text: { label: t("Paragraph") },
            h1: { label: t("Heading 1") },
            h2: { label: t("Heading 2") },
            h3: { label: t("Heading 3") },
            h4: { label: t("Heading 4") },
            h5: { label: t("Heading 5") },
            h6: { label: t("Heading 6") },
            quote: { label: t("Quote") },
            divider: { label: t("Divider") },
          },
          listGroup: {
            label: t("Lists"),
            bulletList: { label: t("Bulleted list") },
            orderedList: { label: t("Numbered list") },
            taskList: { label: t("Task list") },
          },
          advancedGroup: {
            label: t("Advanced"),
            image: { label: t("Image") },
            codeBlock: { label: t("Code block") },
            table: { label: t("Table") },
            math: null,
          },
        },
        [Crepe.Feature.CodeMirror]: {
          theme: codeTheme(),
          searchPlaceholder: t("Search"),
          noResultText: t("No results found"),
          copyText: t("Copy code"),
          previewToggleText: preview => t(preview ? "Show code" : "Preview"),
          previewLabel: t("Preview"),
          previewLoading: t("Loading preview…"),
        },
        [Crepe.Feature.Placeholder]: { text: t("Write something…"), mode: "block" },
      },
    });

    // Empty paragraphs must not turn into raw HTML in the saved Markdown.
    void crepe.editor.remove(remarkPreserveEmptyLinePlugin);
    crepe.editor.use($prose(() => blogDirection({ Plugin, Decoration, DecorationSet })));
    crepe.editor.use($prose(ctx => new Plugin({
      filterTransaction: tr => !tr.docChanged || allowedDocument(tr.doc),
      view: view => {
        const disableRemoteImageLinks = () => {
          view.dom.querySelectorAll<HTMLInputElement>(
            ".milkdown-image-block input.link-input-area, .milkdown-image-inline input.link-input-area",
          ).forEach(input => { input.disabled = true; });
        };
        disableRemoteImageLinks();
        setImages(documentImages(view.state.doc));
        return {
          update(view, previous) {
            disableRemoteImageLinks();
            if (view.state.doc.eq(previous.doc)) return;
            setImages(documentImages(view.state.doc));
            try {
              onChange(getMarkdown()(ctx));
            } catch {
              onFailure();
            }
          },
        };
      },
    })));

    crepe.editor.config(ctx => {
      ctx.set(inlineCodeAttr.key, () => ({ dir: "ltr" }));
      ctx.update(paragraphSchema.key, previous => ctx => {
        const paragraph = previous(ctx);
        return {
          ...paragraph,
          toMarkdown: {
            ...paragraph.toMarkdown,
            runner(state, node) {
              paragraph.toMarkdown.runner(state, node);
              // Milkdown omits children for blank lines and lone trailing breaks.
              // GFM expects an array even when a task has no label yet.
              const serialized = state.top()?.children?.at(-1);
              if (serialized?.type === "paragraph") serialized.children ??= [];
            },
          },
        };
      });
      ctx.update(hardbreakSchema.key, previous => ctx => ({
        ...previous(ctx), linebreakReplacement: true, toDOM: () => ["br"],
      }));
      ctx.update(editorViewOptionsCtx, previous => ({
        ...previous,
        attributes: {
          ...previous.attributes,
          dir: "auto",
          role: "textbox",
          "aria-label": t("Body"),
          "aria-multiline": "true",
        },
        handleKeyDown(view, event) {
          if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
              (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            moveBlock(view, event.key === "ArrowUp" ? -1 : 1);
            return true;
          }
          if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "v") {
            plainPaste.current = true;
            setTimeout(() => { plainPaste.current = false; }, 0);
          }
          return previous.handleKeyDown?.(view, event) ?? false;
        },
        handleDOMEvents: {
          ...previous.handleDOMEvents,
          scroll(view, event) {
            // Crepe watches scroll ancestors, but here the editable element itself scrolls.
            ctx.get(blockServiceInstance.key).relocate();
            return previous.handleDOMEvents?.scroll?.(view, event) ?? false;
          },
          drop(view, event) {
            if (view.dragging || event.dataTransfer?.files.length) return false;
            event.preventDefault();
            return true;
          },
          paste(view, event) {
            const clipboard = event.clipboardData;
            const forcePlainText = plainPaste.current;
            plainPaste.current = false;
            if (!clipboard || clipboard.files.length) return false;
            event.preventDefault();
            const plain = clipboard.getData("text/plain");
            const explicit = clipboard.getData("text/markdown");
            if (forcePlainText || view.state.selection.$from.parent.type.spec.code || (!explicit && !looksLikeMarkdown(plain))) {
              if (plain || explicit) view.pasteText(plain || explicit);
              return true;
            }
            startMarkdownImport(explicit || plain, view, view.state.doc, view.state.selection);
            return true;
          },
        },
      }));

      // Markdown cannot represent every transient state, such as a trailing empty paragraph.
      if (session) ctx.set(editorStateOptionsCtx, options => {
        if (!options.doc) return options;
        try {
          const { schema } = options.doc.type;
          const saved = session.doc ? schema.nodeFromJSON(session.doc) : options.doc;
          saved.check();
          if (saved.type !== schema.topNodeType || !allowedDocument(saved)) return options;
          const doc = saved.eq(options.doc) ? options.doc : saved;
          return { ...options, doc, selection: Selection.fromJSON(doc, session.selection) };
        } catch {
          return options;
        }
      });

    });

    return crepe;
  });

  useEffect(() => {
    if (loading) return;
    const editor = get();
    if (!editor) return onFailure();
    const view = editor.ctx.get(editorViewCtx);
    if (session?.focused) {
      view.focus();
      view.dispatch(view.state.tr.setSelection(view.state.selection).setMeta("addToHistory", false));
    }
    onReady((dirty, focused) => ({
      doc: dirty ? view.state.doc.toJSON() : undefined, selection: view.state.selection.toJSON(), focused,
    }));
    const observer = new MutationObserver(() => editor.action(setCodeMirrorTheme(codeTheme())));
    observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, [loading]);

  async function uploadImage(file: File, pending?: PendingImport) {
    if (file.size > 2_500_000 || (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      setImportMessage(t("Choose a JPEG, PNG or WebP image smaller than 2.5 MB."));
      throw new Error("Unsupported blog image.");
    }
    setUploads(count => count + 1);
    setImportMessage("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      const response = await fetch("/api/me/blog-images", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: btoa(binary) }),
      });
      if (!response.ok) throw new Error(`The image upload was rejected (${response.status}).`);
      const result: unknown = await response.json();
      if (!result || typeof result !== "object" || !("url" in result) || typeof result.url !== "string" || !safeBlogImageUrl(result.url)) {
        throw new Error("The image upload returned an invalid path.");
      }
      return result.url;
    } catch (error) {
      if (!pending || activeImport.current === pending) setImportMessage(t("Image upload failed. Try another file."));
      throw error;
    } finally {
      setUploads(count => count - 1);
    }
  }

  function editImage({ node, pos }: EditorImage, attrs?: { src?: string; alt?: string }) {
    const view = get()?.ctx.get(editorViewCtx);
    if (!view || view.isDestroyed || pos >= view.state.doc.content.size || !view.state.doc.nodeAt(pos)?.eq(node)) {
      setImportMessage(t("Import failed. The draft text is unchanged."));
      return;
    }
    const tr = view.state.tr;
    if (attrs?.alt === undefined) closeHistory(tr);
    view.dispatch(attrs
      ? tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs })
      : tr.delete(pos, pos + node.nodeSize));
  }

  function startMarkdownImport(
    markdown: string,
    view: import("@milkdown/kit/prose/view").EditorView,
    startingDoc: Node,
    selection: Selection,
  ) {
    activeImport.current = null;
    setPendingImport(null);
    const ctx = get()?.ctx;
    if (!ctx || view.isDestroyed || markdown.length > maxMarkdownLength ||
        !view.state.doc.eq(startingDoc) || !view.state.selection.eq(selection)) {
      setImportMessage(t("Import failed. The draft text is unchanged."));
      return;
    }
    const imageUrls = externalMarkdownImages(markdown);
    const placeholders = new Map(imageUrls.map((url, index) => [url, `/api/blog-images/importimage${index}`]));
    const checked = imageUrls.length ? rewriteMarkdownImages(markdown, placeholders) : markdown;
    if (!checked || !importableMarkdown(checked)) {
      setImportMessage(t("Markdown includes unsupported formatting or images that need local copies."));
      return;
    }
    if (imageUrls.length) {
      setPendingImport({ source: markdown, startingDoc, view, selection, imageUrls });
      setImportMessage(t("This Markdown has {count} external images. Choose local copies in the order shown. vhouse will not fetch these URLs.", {
        count: imageUrls.length,
      }));
      return;
    }
    if (insertMarkdown(view, ctx, markdown, startingDoc, selection)) setImportMessage(t("Markdown imported."));
    else setImportMessage(t("Import failed. The draft text is unchanged."));
  }

  async function importImageCopies(files: File[]) {
    const pending = pendingImport;
    if (!pending || !files.length || uploads > 0) return;
    if (!pending.view.state.doc.eq(pending.startingDoc) || !pending.view.state.selection.eq(pending.selection)) {
      setPendingImport(null);
      setImportMessage(t("Import failed. The draft text is unchanged."));
      return;
    }
    if (files.length !== pending.imageUrls.length) {
      setImportMessage(t("Choose exactly {count} image files.", { count: pending.imageUrls.length }));
      return;
    }
    activeImport.current = pending;
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        uploaded.push(await uploadImage(file, pending));
        if (activeImport.current !== pending || pending.view.isDestroyed) return;
      }
      const replacements = new Map(pending.imageUrls.map((url, index) => [url, uploaded[index]]));
      const markdown = rewriteMarkdownImages(pending.source, replacements);
      const ctx = get()?.ctx;
      if (!markdown || !ctx || !insertMarkdown(pending.view, ctx, markdown, pending.startingDoc, pending.selection)) {
        setImportMessage(t("Import failed. The draft text is unchanged."));
        setPendingImport(null);
        return;
      }
      setPendingImport(null);
      setImportMessage(t("Markdown imported."));
    } catch {
      // Keep the pending import available so the author can retry with local files.
    } finally {
      if (activeImport.current === pending) activeImport.current = null;
    }
  }

  async function importFile(file?: File) {
    if (!file) return;
    setImportMessage("");
    const view = get()?.ctx.get(editorViewCtx);
    if (!view || !/\.md$/i.test(file.name)) {
      setImportMessage(t("Choose a .md file."));
      return;
    }
    const startingDoc = view.state.doc;
    const selection = view.state.selection;
    let source: string | null;
    try {
      source = file.size > maxMarkdownFileBytes ? null : readUtf8Markdown(new Uint8Array(await file.arrayBuffer()));
    } catch {
      source = null;
    }
    if (!source) {
      setImportMessage(t("Import failed. The draft text is unchanged."));
      return;
    }
    startMarkdownImport(source, view, startingDoc, selection);
  }

  return <>
    <div className={styles.importer}>
      <button type="button" className="button" onClick={() => fileInput.current?.click()}>{t("Import Markdown file")}</button>
      <div className={styles.blockMoves}>
        {([-1, 1] as const).map(direction => {
          const Icon = direction < 0 ? ArrowUp : ArrowDown;
          const label = t(direction < 0 ? "Move block up" : "Move block down");
          const shortcut = direction < 0 ? "Alt+ArrowUp" : "Alt+ArrowDown";
          return <button key={direction} type="button" className="button" disabled={loading}
            aria-label={label} aria-keyshortcuts={shortcut} title={label + " (" + shortcut + ")"}
            onClick={() => {
              const view = get()?.ctx.get(editorViewCtx);
              if (view) moveBlock(view, direction);
            }}><Icon aria-hidden size={18} /></button>;
        })}
      </div>
      <input ref={fileInput} type="file" accept=".md,text/markdown" aria-label={t("Import Markdown file")} hidden
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void importFile(file);
        }} />
      {(importMessage || uploads > 0 || missingImage) && <span role="status">
        {importMessage || t(uploads > 0 ? "Uploading image…" : "Choose an image or remove the empty block before saving.")}
      </span>}
    </div>
    {pendingImport && <section role="group" className={styles.imageImportPrompt} aria-label={t("Local image copies")}>
      <p>{t("Choose one local image for each URL, in the listed order. vhouse will not download images from the web.")}</p>
      <ol>{pendingImport.imageUrls.map((url, index) => <li key={url}>
        <span>{t("Image {index}", { index: index + 1 })}</span>
        <code>{url}</code>
      </li>)}</ol>
      <div className={styles.importer}>
        <button type="button" className="button" disabled={uploads > 0} onClick={() => imageCopiesInput.current?.click()}>
          {t("Choose local image copies")}
        </button>
        <button type="button" className="button" onClick={() => {
          activeImport.current = null;
          setPendingImport(null);
          setImportMessage(t("Markdown import canceled."));
        }}>{t("Cancel")}</button>
        <input ref={imageCopiesInput} type="file" accept="image/jpeg,image/png,image/webp" aria-label={t("Choose local image copies")} hidden multiple
          onChange={event => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            void importImageCopies(files);
          }} />
      </div>
    </section>}
    <Milkdown />
    {images.length > 0 && <details>
      <summary>{t("Image details")}</summary>
      {images.map((image, index) => <fieldset key={image.pos} className={styles.imageImportPrompt} disabled={uploads > 0}>
        <legend>{t("Image {index}", { index: index + 1 })}</legend>
        <label>{t("Alternative text")}
          <input dir="auto" value={image.node.attrs.alt ?? ""} onChange={event => editImage(image, { alt: event.target.value })} />
        </label>
        <label>{t("Replace image")}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void uploadImage(file).then(src => editImage(image, { src }), () => {});
          }} />
        </label>
        <button className="button" type="button" onClick={() => editImage(image)}>{t("Remove image {index}", { index: index + 1 })}</button>
      </fieldset>)}
    </details>}
  </>;
}

export function supported(source: string) {
  if (!source.trim()) return true;
  try {
    return prepareBlog(parseBlogMarkdown(source));
  } catch {
    return false;
  }
}

export function BlogEditor(props: Props) {
  return <MilkdownProvider><EditorView {...props} /></MilkdownProvider>;
}
