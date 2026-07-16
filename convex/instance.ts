import { query } from "./_generated/server";

// Public, unauthenticated: whether the instance still needs its first (admin)
// account. Drives the landing page (first-run admin bootstrap vs sign-in-only).
export const bootstrapNeeded = query({
  args: {},
  handler: async (ctx) => {
    const firstProfile = await ctx.db.query("profiles").first();
    return firstProfile === null;
  },
});
