import type { Project, ProjectAiTool, Maker } from "../../lib/types";
import type { ImageDraft } from "./project-images";

/** Everything typed into the project form, apart from its images. */
export type ProjectDraftFields = {
  name: string; tagline: string; description: string; website: string; repositoryUrl: string;
  category: Project["category"]; kind: string; stage: Project["stage"]; businessModel: string;
  technologies: string[]; aiStack: ProjectAiTool[]; links: NonNullable<Project["links"]>; coOwners: Maker[];
  deployAfterSave: boolean;
};
type StoredFields<Fields> = { id: string; share: string; savedAt: number; imageCount: number; fields: Fields };
type StoredImages = { id: string; images: ImageDraft[] };
export type StoredProject<Fields> = StoredFields<Fields> & StoredImages;

const lifetime = 7 * 24 * 60 * 60 * 1000;
const store = "parts";
let connection: Promise<IDBDatabase> | undefined;

function open() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("vhouse-project-draft", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => {
      request.result.onclose = () => { connection = undefined; };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function run<T>(mode: IDBTransactionMode, action: (parts: IDBObjectStore) => IDBRequest<T>) {
  const work = open().then((database) => new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(store, mode);
    const request = action(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  }));
  // Some private windows never answer. The form must still open and say what it could not keep.
  return Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Storage timed out")), 4000))]);
}

const succeeded = (work: Promise<unknown>) => work.then(() => true, () => false);

// Images are a separate record, so running out of space never costs the text.
export const saveDraftFields = <Fields>(value: StoredFields<Fields>) => succeeded(run("readwrite", (parts) => parts.put(value, "fields")));
export const saveDraftImages = (value: StoredImages) => succeeded(run("readwrite", (parts) => parts.put(value, "images")));
export const clearProjectDraft = () => succeeded(run("readwrite", (parts) => parts.clear()));

/** Returns the kept project, unless the page was opened to share something else. */
export async function loadProjectDraft<Fields>(share: string): Promise<StoredProject<Fields> | null> {
  try {
    const kept = await run<StoredFields<Fields> | undefined>("readonly", (parts) => parts.get("fields"));
    if (!kept || (share && share !== kept.share)) return null;
    if (Date.now() - kept.savedAt > lifetime) {
      await clearProjectDraft();
      return null;
    }
    const images = await run<StoredImages | undefined>("readonly", (parts) => parts.get("images")).catch(() => undefined);
    return { ...kept, images: images?.id === kept.id ? images.images : [] };
  } catch {
    return null;
  }
}
