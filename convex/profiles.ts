import { v } from "convex/values";
import { internalQuery } from "./_generated/server";
import { appError, ERROR_CODES } from "./lib/errors";
import { authedMutationV, authedQueryV } from "./lib/functions";

// Internal: look up a user's role by id (used by Node actions to gate admin ops,
// since actions have no ctx.db).
export const getRole = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .unique();
    return profile?.role ?? null;
  },
});

const settingsValidator = v.object({
  theme: v.optional(v.string()),
  density: v.optional(v.string()),
  undoSendSeconds: v.optional(v.number()),
  blockRemoteImages: v.optional(v.boolean()),
  keyboardShortcuts: v.optional(v.boolean()),
});

export const getMine = authedQueryV({
  args: {},
  handler: async (ctx) =>
    ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
      .unique(),
});

// Create the profile on first use (idempotent). The FIRST profile created on the
// instance is the admin; everyone after is a regular user.
export const ensure = authedMutationV({
  args: { displayName: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
      .unique();
    if (existing) return existing._id;

    const anyProfile = await ctx.db.query("profiles").first();
    const role = anyProfile === null ? "admin" : "user";

    return ctx.db.insert("profiles", {
      userId: ctx.userId,
      role,
      displayName: args.displayName,
      createdAt: Date.now(),
    });
  },
});

export const updateSettings = authedMutationV({
  args: { settings: settingsValidator, displayName: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
      .unique();
    if (!existing) throw appError(ERROR_CODES.NOT_FOUND, "Profile not found.");

    const merged = { ...(existing.settings ?? {}), ...args.settings };
    const patch: Record<string, unknown> = { settings: merged };
    if (args.displayName !== undefined) patch.displayName = args.displayName;
    await ctx.db.patch(existing._id, patch);
  },
});
