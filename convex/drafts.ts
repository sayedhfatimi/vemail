import { v } from "convex/values";
import { authedMutationV, authedQueryV } from "./lib/functions";

const attachmentInput = v.object({
  storageId: v.id("_storage"),
  filename: v.string(),
  contentType: v.string(),
});

export const listMine = authedQueryV({
  args: {},
  handler: async (ctx) =>
    ctx.db
      .query("drafts")
      .withIndex("by_owner", (q) => q.eq("ownerUserId", ctx.userId))
      .order("desc")
      .collect(),
});

export const get = authedQueryV({
  args: { draftId: v.id("drafts") },
  handler: async (ctx, args) => {
    const d = await ctx.db.get(args.draftId);
    return d && d.ownerUserId === ctx.userId ? d : null;
  },
});

// Create or update a draft (autosave). Returns the draft id.
export const save = authedMutationV({
  args: {
    draftId: v.optional(v.id("drafts")),
    fromAddressId: v.optional(v.id("addresses")),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyHtml: v.string(),
    attachments: v.optional(v.array(attachmentInput)),
    inReplyToMessageId: v.optional(v.id("messages")),
  },
  handler: async (ctx, args) => {
    const { draftId, ...fields } = args;
    const now = Date.now();
    if (draftId) {
      const existing = await ctx.db.get(draftId);
      if (existing && existing.ownerUserId === ctx.userId) {
        await ctx.db.patch(draftId, { ...fields, updatedAt: now });
        return draftId;
      }
    }
    return ctx.db.insert("drafts", {
      ownerUserId: ctx.userId,
      ...fields,
      updatedAt: now,
    });
  },
});

export const remove = authedMutationV({
  args: { draftId: v.id("drafts") },
  handler: async (ctx, args) => {
    const d = await ctx.db.get(args.draftId);
    if (d && d.ownerUserId === ctx.userId) await ctx.db.delete(args.draftId);
  },
});
