import { v } from "convex/values";
import { authedMutationV, authedQueryV } from "./lib/functions";
import { requireOwnedBy } from "./lib/owner";

export const listMine = authedQueryV({
  args: {},
  handler: async (ctx) =>
    ctx.db
      .query("signatures")
      .withIndex("by_owner", (q) => q.eq("ownerUserId", ctx.userId))
      .collect(),
});

// Create or replace the signature for one of your owned addresses. Setting it as
// default clears the default flag on your other signatures.
export const upsert = authedMutationV({
  args: {
    addressId: v.id("addresses"),
    html: v.string(),
    isDefault: v.boolean(),
  },
  handler: async (ctx, args) => {
    requireOwnedBy(ctx.userId, await ctx.db.get(args.addressId));

    if (args.isDefault) {
      const mine = await ctx.db
        .query("signatures")
        .withIndex("by_owner", (q) => q.eq("ownerUserId", ctx.userId))
        .collect();
      for (const s of mine) {
        if (s.isDefault) await ctx.db.patch(s._id, { isDefault: false });
      }
    }

    const existing = await ctx.db
      .query("signatures")
      .withIndex("by_address", (q) => q.eq("addressId", args.addressId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        html: args.html,
        isDefault: args.isDefault,
      });
      return existing._id;
    }
    return ctx.db.insert("signatures", {
      ownerUserId: ctx.userId,
      addressId: args.addressId,
      html: args.html,
      isDefault: args.isDefault,
    });
  },
});

export const remove = authedMutationV({
  args: { signatureId: v.id("signatures") },
  handler: async (ctx, args) => {
    const sig = requireOwnedBy(ctx.userId, await ctx.db.get(args.signatureId));
    await ctx.db.delete(sig._id);
  },
});
