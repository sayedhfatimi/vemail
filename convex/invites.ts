import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { appError, ERROR_CODES } from "./lib/errors";
import { adminMutationV, adminQueryV } from "./lib/functions";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Admin: create a tokenized invite. Returns the RAW token once so the caller can
// build the shareable /invite/<token> link (only the SHA-256 hash is stored).
export const create = adminMutationV({
  args: {
    email: v.string(),
    preAssignedAddresses: v.optional(
      v.array(v.object({ prefix: v.string(), domain: v.string() })),
    ),
  },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    if (!email.includes("@")) {
      throw appError(ERROR_CODES.INVALID_INPUT, "Enter a valid email address.");
    }
    const token = randomToken();
    const tokenHash = await sha256Hex(token);
    const now = Date.now();
    await ctx.db.insert("invites", {
      email,
      tokenHash,
      invitedBy: ctx.userId,
      preAssignedAddresses: args.preAssignedAddresses,
      status: "pending",
      expiresAt: now + INVITE_TTL_MS,
      createdAt: now,
    });
    return { token, email };
  },
});

// Admin: list invites (never exposes the token hash).
export const list = adminQueryV({
  args: {},
  handler: async (ctx) => {
    const invites = await ctx.db.query("invites").collect();
    return invites
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((i) => ({
        _id: i._id,
        email: i.email,
        status: i.status,
        expiresAt: i.expiresAt,
        createdAt: i.createdAt,
        acceptedUserId: i.acceptedUserId,
      }));
  },
});

// Admin: revoke a still-pending invite.
export const revoke = adminMutationV({
  args: { inviteId: v.id("invites") },
  handler: async (ctx, args) => {
    const invite = await ctx.db.get(args.inviteId);
    if (!invite) throw appError(ERROR_CODES.NOT_FOUND, "Invite not found.");
    if (invite.status === "pending") {
      await ctx.db.patch(args.inviteId, { status: "revoked" });
    }
  },
});

// Public: validate a raw invite token (for the accept page). Returns the target
// email if the token is a live pending invite. Consumption happens atomically at
// account creation (the auth create hook), not here.
export const redeem = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const tokenHash = await sha256Hex(args.token);
    const invite = await ctx.db
      .query("invites")
      .withIndex("by_token", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (
      !invite ||
      invite.status !== "pending" ||
      invite.expiresAt < Date.now()
    ) {
      return { valid: false as const };
    }
    // Mark the invite as redeemed — this is what authorizes the subsequent
    // signup (the auth create-hook requires a recent redemption, so possessing
    // the raw token is required, not just knowing the invited email).
    await ctx.db.patch(invite._id, { redeemedAt: Date.now() });
    return { valid: true as const, email: invite.email ?? null };
  },
});
