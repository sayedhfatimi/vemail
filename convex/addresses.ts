import { v } from "convex/values";
import { internalQuery } from "./_generated/server";
import { appError, ERROR_CODES } from "./lib/errors";
import {
  adminMutationV,
  adminQueryV,
  authedMutationV,
  authedQueryV,
} from "./lib/functions";
import { requireOwnedBy } from "./lib/owner";

const PREFIX_RE = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

async function assertClaimable(
  ctx: { db: import("./_generated/server").QueryCtx["db"] },
  prefix: string,
  domain: string,
) {
  if (!PREFIX_RE.test(prefix)) {
    throw appError(
      ERROR_CODES.INVALID_INPUT,
      "Prefix may use letters, numbers, dots, dashes and underscores.",
    );
  }
  const dom = await ctx.db
    .query("domains")
    .withIndex("by_domain", (q) => q.eq("domain", domain))
    .unique();
  if (!dom || dom.status !== "verified") {
    throw appError(ERROR_CODES.INVALID_INPUT, "That domain isn't verified.");
  }
  const existing = await ctx.db
    .query("addresses")
    .withIndex("by_prefix_domain", (q) =>
      q.eq("prefix", prefix).eq("domain", domain),
    )
    .unique();
  if (existing) {
    throw appError(
      ERROR_CODES.INVALID_INPUT,
      `${prefix}@${domain} is already taken.`,
    );
  }
}

// Internal: which user owns prefix@domain (inbound routing). Null if unclaimed.
export const ownerOf = internalQuery({
  args: { prefix: v.string(), domain: v.string() },
  handler: async (ctx, args) => {
    const addr = await ctx.db
      .query("addresses")
      .withIndex("by_prefix_domain", (q) =>
        q.eq("prefix", args.prefix).eq("domain", args.domain),
      )
      .unique();
    return addr ? { ownerUserId: addr.ownerUserId } : null;
  },
});

// The signed-in user's owned addresses (also the compose from-picker source).
export const listMine = authedQueryV({
  args: {},
  handler: async (ctx) =>
    ctx.db
      .query("addresses")
      .withIndex("by_owner", (q) => q.eq("ownerUserId", ctx.userId))
      .collect(),
});

// Self-claim a prefix@domain under a verified domain (uniqueness enforced).
export const claim = authedMutationV({
  args: {
    prefix: v.string(),
    domain: v.string(),
    label: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const prefix = args.prefix.trim().toLowerCase();
    const domain = args.domain.trim().toLowerCase();
    await assertClaimable(ctx, prefix, domain);
    return ctx.db.insert("addresses", {
      ownerUserId: ctx.userId,
      prefix,
      domain,
      label: args.label?.trim() || undefined,
      createdAt: Date.now(),
    });
  },
});

// Remove one of your own addresses (plus its signatures).
export const remove = authedMutationV({
  args: { addressId: v.id("addresses") },
  handler: async (ctx, args) => {
    const addr = requireOwnedBy(ctx.userId, await ctx.db.get(args.addressId));
    const sigs = await ctx.db
      .query("signatures")
      .withIndex("by_address", (q) => q.eq("addressId", addr._id))
      .collect();
    for (const s of sigs) await ctx.db.delete(s._id);
    await ctx.db.delete(addr._id);
  },
});

// --- Admin oversight ---

// Every address across all users, annotated with the owner's display name.
export const listAll = adminQueryV({
  args: {},
  handler: async (ctx) => {
    const [addrs, profiles] = await Promise.all([
      ctx.db.query("addresses").collect(),
      ctx.db.query("profiles").collect(),
    ]);
    const nameById = new Map(
      profiles.map((p) => [p.userId, p.displayName ?? null]),
    );
    return addrs
      .map((a) => ({ ...a, ownerName: nameById.get(a.ownerUserId) ?? null }))
      .sort((a, b) => a.domain.localeCompare(b.domain));
  },
});

// Admin: revoke any user's address (plus its signatures).
export const revokeAny = adminMutationV({
  args: { addressId: v.id("addresses") },
  handler: async (ctx, args) => {
    const addr = await ctx.db.get(args.addressId);
    if (!addr) return;
    const sigs = await ctx.db
      .query("signatures")
      .withIndex("by_address", (q) => q.eq("addressId", addr._id))
      .collect();
    for (const s of sigs) await ctx.db.delete(s._id);
    await ctx.db.delete(addr._id);
  },
});
