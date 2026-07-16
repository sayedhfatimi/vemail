import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  authResultsValidator,
  deliveryStatusValidator,
  domainStatusValidator,
  inviteStatusValidator,
  messageDirectionValidator,
  pendingSendStatusValidator,
  userRoleValidator,
} from "./lib/constants";

// Conventions:
// - `userId` is the Better Auth user id (string), keyed via the auth component.
// - Auth tables (user/session/account/twoFactor) live in the betterAuth component,
//   NOT here.
// - Timestamps are epoch millis (v.number()).
export default defineSchema({
  // App-specific per-user record. First registered user becomes `admin`.
  profiles: defineTable({
    userId: v.string(),
    role: userRoleValidator,
    displayName: v.optional(v.string()),
    // User preferences (all optional; sensible defaults applied in the UI).
    settings: v.optional(
      v.object({
        theme: v.optional(v.string()), // "light" | "dark" | "system"
        density: v.optional(v.string()), // "comfortable" | "compact"
        undoSendSeconds: v.optional(v.number()),
        blockRemoteImages: v.optional(v.boolean()),
        keyboardShortcuts: v.optional(v.boolean()),
      }),
    ),
    createdAt: v.number(),
  }).index("by_user", ["userId"]),

  // Tokenized invite links (admin-issued). Signup is otherwise closed.
  invites: defineTable({
    email: v.optional(v.string()),
    tokenHash: v.string(), // SHA-256 of the raw token (raw token only in the link)
    invitedBy: v.string(), // admin userId
    preAssignedAddresses: v.optional(
      v.array(v.object({ prefix: v.string(), domain: v.string() })),
    ),
    status: inviteStatusValidator,
    expiresAt: v.number(),
    // Set when the raw token is presented on the accept page. Signup is only
    // allowed for an invite that was redeemed (proving the link was possessed)
    // within a short window — the email match alone is NOT sufficient.
    redeemedAt: v.optional(v.number()),
    acceptedUserId: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_token", ["tokenHash"]),

  // Singleton: the one shared Resend account for this instance. Secrets are
  // AES-256-GCM encrypted at rest under VEMAIL_ENCRYPTION_KEY; never returned raw.
  resendConfig: defineTable({
    apiKeyCipher: v.string(),
    apiKeyIv: v.string(),
    apiKeyTag: v.string(),
    webhookSecretCipher: v.optional(v.string()),
    webhookSecretIv: v.optional(v.string()),
    webhookSecretTag: v.optional(v.string()),
    // Non-secret display hint (e.g. "re_••••1234"), safe to return to the client.
    apiKeyMasked: v.optional(v.string()),
    fromDefaultName: v.optional(v.string()),
    updatedBy: v.string(),
    updatedAt: v.number(),
  }),

  // Domains added to the shared Resend account (admin-managed). dnsRecords are
  // cached from Resend to drive the guided setup UI.
  domains: defineTable({
    domain: v.string(),
    resendDomainId: v.string(),
    status: domainStatusValidator,
    dnsRecords: v.array(
      v.object({
        record: v.optional(v.string()), // e.g. "SPF" | "DKIM" | "DMARC"
        name: v.string(),
        type: v.string(), // MX | TXT | CNAME
        value: v.string(),
        priority: v.optional(v.number()),
        ttl: v.optional(v.string()),
        status: v.optional(v.string()),
      }),
    ),
    createdAt: v.number(),
  })
    .index("by_domain", ["domain"])
    .index("by_status", ["status"]),

  // Owned receiving mailboxes: prefix@domain, one owner each (many per user).
  addresses: defineTable({
    ownerUserId: v.string(),
    prefix: v.string(),
    domain: v.string(),
    label: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_owner", ["ownerUserId"])
    .index("by_prefix_domain", ["prefix", "domain"]),

  // Per-address signatures (one may be marked default per user).
  signatures: defineTable({
    ownerUserId: v.string(),
    addressId: v.id("addresses"),
    html: v.string(),
    isDefault: v.boolean(),
  })
    .index("by_owner", ["ownerUserId"])
    .index("by_address", ["addressId"]),

  // User-defined labels.
  labels: defineTable({
    ownerUserId: v.string(),
    name: v.string(),
    color: v.string(),
    createdAt: v.number(),
  }).index("by_owner", ["ownerUserId"]),

  messages: defineTable({
    recipientUserId: v.string(), // owner whose inbox this belongs to
    direction: messageDirectionValidator,
    fromEmail: v.string(),
    fromName: v.optional(v.string()),
    toAddress: v.string(), // the owned address this hit (inbound) / sent-as (outbound)
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyHtml: v.optional(v.string()),
    bodyText: v.optional(v.string()),
    snippet: v.optional(v.string()),
    messageId: v.optional(v.string()), // RFC 5322 Message-ID
    inReplyTo: v.optional(v.string()),
    threadId: v.optional(v.string()),
    resendMessageId: v.optional(v.string()),
    authResults: v.optional(authResultsValidator), // SPF/DKIM/DMARC (inbound)
    starred: v.optional(v.boolean()),
    readAt: v.optional(v.number()),
    archivedAt: v.optional(v.number()),
    trashedAt: v.optional(v.number()),
    labelIds: v.optional(v.array(v.id("labels"))),
    createdAt: v.number(),
  })
    .index("by_recipient_and_direction", ["recipientUserId", "direction"])
    .index("by_recipient", ["recipientUserId"])
    .index("by_thread", ["threadId"])
    .index("by_messageId", ["messageId"])
    .index("by_resendMessageId", ["resendMessageId"])
    .searchIndex("search_body", {
      searchField: "bodyText",
      filterFields: ["recipientUserId", "direction"],
    })
    .searchIndex("search_subject", {
      searchField: "subject",
      filterFields: ["recipientUserId", "direction"],
    }),

  messageAttachments: defineTable({
    messageId: v.id("messages"),
    storageId: v.id("_storage"),
    filename: v.string(),
    contentType: v.string(),
    sizeBytes: v.number(),
    inline: v.optional(v.boolean()),
    contentId: v.optional(v.string()), // cid: for inline images
  }).index("by_message", ["messageId"]),

  // Autosaved compose drafts.
  drafts: defineTable({
    ownerUserId: v.string(),
    fromAddressId: v.optional(v.id("addresses")),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyHtml: v.string(),
    attachments: v.optional(
      v.array(
        v.object({
          storageId: v.id("_storage"),
          filename: v.string(),
          contentType: v.string(),
        }),
      ),
    ),
    inReplyToMessageId: v.optional(v.id("messages")),
    updatedAt: v.number(),
  }).index("by_owner", ["ownerUserId"]),

  // Undo-send queue: a scheduled send that can be cancelled within the window.
  pendingSends: defineTable({
    ownerUserId: v.string(),
    fromAddress: v.string(),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyHtml: v.string(),
    bodyText: v.optional(v.string()),
    attachments: v.optional(
      v.array(
        v.object({
          storageId: v.id("_storage"),
          filename: v.string(),
          contentType: v.string(),
        }),
      ),
    ),
    inReplyToMessageId: v.optional(v.id("messages")),
    scheduledFnId: v.optional(v.id("_scheduled_functions")),
    sendAt: v.number(),
    status: pendingSendStatusValidator,
  })
    .index("by_owner", ["ownerUserId"])
    .index("by_status", ["status"]),

  // Polymorphic delivery log (send + delivery events), keyed by Resend emailId.
  emailRecords: defineTable({
    emailId: v.string(),
    messageId: v.optional(v.id("messages")),
    direction: messageDirectionValidator,
    status: deliveryStatusValidator,
    toAddress: v.optional(v.string()),
    lastEventAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_emailId", ["emailId"])
    .index("by_message", ["messageId"]),

  // Dead-letter: inbound mail to an unconfigured prefix (admin visibility).
  unmatchedInbound: defineTable({
    toAddress: v.string(),
    fromEmail: v.string(),
    subject: v.optional(v.string()),
    resendEmailId: v.optional(v.string()),
    receivedAt: v.number(),
  }).index("by_received", ["receivedAt"]),
});
