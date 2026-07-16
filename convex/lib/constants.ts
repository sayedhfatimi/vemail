import { type Validator, v } from "convex/values";

// Single source of truth for enum-like domain values + their Convex validators.

// Roles: the first registered user becomes `admin` (configures Resend + domains
// and invites others); everyone else is a `user`.
export const USER_ROLES = ["admin", "user"] as const;

// A stored message is either received (inbound) or sent (outbound).
export const MESSAGE_DIRECTIONS = ["inbound", "outbound"] as const;

// Lifecycle of a domain the admin adds to the shared Resend account.
export const DOMAIN_STATUSES = ["pending", "verified", "failed"] as const;

// Tokenized invite lifecycle.
export const INVITE_STATUSES = ["pending", "accepted", "revoked"] as const;

// Resend delivery-event states (from webhook `email.*` events).
export const DELIVERY_STATUSES = [
  "queued",
  "sent",
  "delivered",
  "bounced",
  "complained",
  "failed",
] as const;

// Per-message sender-authentication verdicts, parsed from inbound headers.
export const AUTH_RESULTS = ["pass", "fail", "neutral", "none"] as const;

// Undo-send queue state.
export const PENDING_SEND_STATUSES = ["pending", "sent", "cancelled"] as const;

export type UserRole = (typeof USER_ROLES)[number];
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];
export type DomainStatus = (typeof DOMAIN_STATUSES)[number];
export type InviteStatus = (typeof INVITE_STATUSES)[number];
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export type AuthResult = (typeof AUTH_RESULTS)[number];
export type PendingSendStatus = (typeof PENDING_SEND_STATUSES)[number];

// Build a Convex union-of-literals validator from a readonly string tuple,
// preserving the literal-union type (so document fields are typed as the union).
const lit = <T extends string>(values: readonly T[]): Validator<T> =>
  v.union(
    ...(values.map((value) => v.literal(value)) as unknown as [
      Validator<T>,
      Validator<T>,
      ...Validator<T>[],
    ]),
  ) as unknown as Validator<T>;

export const userRoleValidator = lit(USER_ROLES);
export const messageDirectionValidator = lit(MESSAGE_DIRECTIONS);
export const domainStatusValidator = lit(DOMAIN_STATUSES);
export const inviteStatusValidator = lit(INVITE_STATUSES);
export const deliveryStatusValidator = lit(DELIVERY_STATUSES);
export const authResultValidator = lit(AUTH_RESULTS);
export const pendingSendStatusValidator = lit(PENDING_SEND_STATUSES);

// Sender-auth verdict triple stored on inbound messages (trust badge source).
export const authResultsValidator = v.object({
  spf: authResultValidator,
  dkim: authResultValidator,
  dmarc: authResultValidator,
});
