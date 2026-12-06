import { describe, expect, it } from "vitest";
import { mediaKind } from "./ui";

describe("uploaded asset media detection", () => {
  it("detects videos by their original file extension even with a generic storage MIME", () => {
    expect(mediaKind("https://storage.example/private/movie.mp4?token=abc", "application/octet-stream")).toBe("video");
  });

  it("detects extensionless GIFs by MIME type", () => {
    expect(mediaKind("https://storage.example/private/asset-id?token=abc", "image/gif")).toBe("image");
  });

  it("detects extensionless SVGA and audio assets by MIME type", () => {
    expect(mediaKind("https://storage.example/private/animation-id", "application/x-svga")).toBe("svga");
    expect(mediaKind("https://storage.example/private/sound-id", "audio/mpeg")).toBe("audio");
  });

  it("does not misclassify unknown binary uploads as images", () => {
    expect(mediaKind("https://storage.example/private/unknown-id", "application/octet-stream")).toBe("file");
  });
});
