import type { EntryKind } from "./useEntryPreview";

export function entryPresentation(kind: EntryKind) {
  return { showMount: kind === "mount", showBar: kind === "bar" };
}