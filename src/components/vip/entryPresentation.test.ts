import { describe, expect, it } from "vitest";
import { entryPresentation } from "./entryPresentation";

describe("Independent privilege playback", () => {
  it("shows only the entrance when an entrance is selected", () => {
    expect(entryPresentation("mount")).toEqual({ showMount: true, showBar: false });
  });
  it("shows only the room entry bar when a bar is selected", () => {
    expect(entryPresentation("bar")).toEqual({ showMount: false, showBar: true });
  });
});