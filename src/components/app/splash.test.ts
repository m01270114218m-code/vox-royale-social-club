import { describe, expect, it } from "vitest";
import { SPLASH_SECONDS, SPLASH_PRELOAD_SECONDS, SPLASH_DISPLAY_SECONDS, splashAd } from "./splash";

const assets = [{ id: "a1", url: "https://x/ad.jpg", mime: "image/jpeg" }];

describe("opening ad", () => {
  it("preloads for 5 seconds then displays for 5 seconds (10 seconds total)", () => { expect(SPLASH_PRELOAD_SECONDS).toBe(5); expect(SPLASH_DISPLAY_SECONDS).toBe(5); expect(SPLASH_SECONDS).toBe(10); });
  it("shows the image the admin chose when enabled", () => {
    expect(splashAd([{ key: "splash", value: { enabled: true, asset_id: "a1" } }], assets)).toEqual({ url: "https://x/ad.jpg", mime: "image/jpeg" });
  });
  it("shows nothing when turned off, unset or the file is gone", () => {
    expect(splashAd([{ key: "splash", value: { enabled: false, asset_id: "a1" } }], assets)).toBeNull();
    expect(splashAd([], assets)).toBeNull();
    expect(splashAd([{ key: "splash", value: { enabled: true, asset_id: "zz" } }], assets)).toBeNull();
  });
});
