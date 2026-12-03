import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ENTRY_DURATION_MS, useEntryPreview } from "./useEntryPreview";

afterEach(() => vi.useRealTimers());

describe("Room entry preview", () => {
  it("keeps a replay visible until its own complete duration has elapsed", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useEntryPreview());
    act(() => result.current.playEntry("bar"));
    const firstId = result.current.entry?.id;
    act(() => vi.advanceTimersByTime(3000));
    act(() => result.current.playEntry("bar"));
    expect(result.current.entry?.id).not.toBe(firstId);
    act(() => vi.advanceTimersByTime(800));
    expect(result.current.entry?.kind).toBe("bar");
    act(() => vi.advanceTimersByTime(ENTRY_DURATION_MS - 800));
    expect(result.current.entry).toBeNull();
  });

  it("clears a mount preview when the tier is changed", () => {
    const { result } = renderHook(() => useEntryPreview());
    act(() => result.current.playEntry("mount"));
    expect(result.current.entry?.kind).toBe("mount");
    act(() => result.current.clearEntry());
    expect(result.current.entry).toBeNull();
  });
});