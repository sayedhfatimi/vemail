/**
 * Feature gating for genuinely-optional outward integrations. Email is NOT gated
 * here — it is vemail's core capability, and "is email configured?" is a Convex
 * query on `resendConfig`, not an env flag. This module only covers optional
 * add-ons that are OFF unless their env vars are present.
 *
 * `publicFeatures()` returns the browser-safe subset.
 */

export const serverFeatures = {
  // Privacy-friendly analytics (Rybbit / Plausible / Umami).
  analytics: Boolean(
    process.env.ANALYTICS_SCRIPT_URL && process.env.ANALYTICS_SITE_ID,
  ),
} as const;

export type PublicFeatures = {
  analytics: boolean;
};

export function publicFeatures(): PublicFeatures {
  return {
    analytics: serverFeatures.analytics,
  };
}
