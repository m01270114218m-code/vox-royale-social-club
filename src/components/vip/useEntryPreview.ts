import { useEffect, useRef, useState } from "react";

export type EntryKind = "bar" | "mount";
export const ENTRY_DURATION_MS = 3800;

export function useEntryPreview() {
  const sequence = useRef(0);
  const [entry, setEntry] = useState<{ id: number; kind: EntryKind } | null>(null);
  useEffect(() => {
    if (!entry) return;
    const timer = window.setTimeout(() => setEntry(null), ENTRY_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [entry]);
  const playEntry = (kind: EntryKind) => {
    sequence.current += 1;
    setEntry({ id: sequence.current, kind });
  };
  return { entry, playEntry, clearEntry: () => setEntry(null) };
}