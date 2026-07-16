import { v } from "convex/values";
import { appError, ERROR_CODES } from "./lib/errors";
import { authedMutationV, authedQueryV } from "./lib/functions";
import { requireOwnedBy } from "./lib/owner";

export const listMine = authedQueryV({
  args: {},
  handler: async (ctx) =>
    ctx.db
      .query("labels")
      .withIndex("by_owner", (q) => q.eq("ownerUserId", ctx.userId))
      .collect(),
});

export const create = authedMutationV({
  args: { name: v.string(), color: v.string() },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) throw appError(ERROR_CODES.INVALID_INPUT, "Name your label.");
    return ctx.db.insert("labels", {
      ownerUserId: ctx.userId,
      name,
      color: args.color,
      createdAt: Date.now(),
    });
  },
});

export const remove = authedMutationV({
  args: { labelId: v.id("labels") },
  handler: async (ctx, args) => {
    const label = requireOwnedBy(ctx.userId, await ctx.db.get(args.labelId));
    // Strip the label from any messages that carry it.
    const tagged = await ctx.db
      .query("messages")
      .withIndex("by_recipient", (q) => q.eq("recipientUserId", ctx.userId))
      .collect();
    for (const m of tagged) {
      if (m.labelIds?.some((id) => id === label._id)) {
        await ctx.db.patch(m._id, {
          labelIds: m.labelIds.filter((id) => id !== label._id),
        });
      }
    }
    await ctx.db.delete(label._id);
  },
});
