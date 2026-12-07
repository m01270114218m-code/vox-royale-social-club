import levelFallback from "@/assets/icons/level.webp";

// Use files shipped with this app. The previous .asset.json imports pointed to
// an old external asset service that is no longer part of this deployment.
export const vipArtwork = Array.from({ length: 12 }, (_, index) => `/vip-new/vip${index + 1}/title.webp`);
export const levelsArtwork = Array.from({ length: 100 }, () => levelFallback);
