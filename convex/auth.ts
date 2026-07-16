import { createClient, type GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { betterAuth } from "better-auth/minimal";
import { twoFactor } from "better-auth/plugins";
import type { GenericMutationCtx } from "convex/server";
import { components } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { query } from "./_generated/server";
import authConfig from "./auth.config";

const siteUrl = process.env.SITE_URL ?? "http://localhost:3000";

// A redeemed invite authorizes signup only for this long after the accept page
// presented its token — keeps the redeem→signup window short.
const INVITE_REDEEM_WINDOW_MS = 30 * 60 * 1000; // 30 minutes

// Component client: bridges Convex <-> Better Auth and exposes helpers.
export const authComponent = createClient<DataModel>(components.betterAuth);

// vemail is INVITE-ONLY. There is no open registration: account creation is
// allowed only for (a) the first account on the instance (admin bootstrap) or
// (b) an email that matches a pending, unexpired invite. Enforced at the auth
// layer via a Better Auth create hook so the sign-up endpoint itself is gated.
async function assertSignupAllowed(
  ctx: GenericCtx<DataModel>,
  email: string | undefined,
): Promise<void> {
  // During account creation the auth adapter runs inside a mutation, so `db` is
  // available; in read-only contexts this hook does not run.
  const { db } = ctx as unknown as GenericMutationCtx<DataModel>;
  if (!db) return;

  const firstProfile = await db.query("profiles").first();
  if (firstProfile === null) return; // bootstrap: the very first account (admin)

  const normalized = (email ?? "").toLowerCase();
  const now = Date.now();
  const invites = await db.query("invites").collect();
  // Allow only when a pending invite for this email was REDEEMED (its raw token
  // presented on the accept page) within the window — knowing the invited email
  // is not enough; the invite link must have been possessed.
  const match = invites.find(
    (i) =>
      i.status === "pending" &&
      i.expiresAt > now &&
      (i.email ?? "").toLowerCase() === normalized &&
      typeof i.redeemedAt === "number" &&
      now - i.redeemedAt < INVITE_REDEEM_WINDOW_MS,
  );
  if (!match) {
    throw new Error(
      "Registration is by invitation only — open your invite link to continue.",
    );
  }
  // Consume the invite (single-use).
  await db.patch(match._id, {
    status: "accepted",
    acceptedUserId: normalized,
  });
}

export const createAuth = (ctx: GenericCtx<DataModel>) =>
  betterAuth({
    baseURL: siteUrl,
    database: authComponent.adapter(ctx),
    // Email/password with no email-verification requirement. Account recovery
    // without email is covered by the two-factor plugin's backup codes.
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            await assertSignupAllowed(ctx, user.email);
          },
        },
      },
    },
    plugins: [
      // TOTP two-factor (supported by the default component schema).
      twoFactor(),
      // Required for Convex compatibility — keep last.
      convex({ authConfig }),
    ],
  });

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => authComponent.getAuthUser(ctx),
});
