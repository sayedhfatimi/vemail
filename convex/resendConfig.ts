import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { domainStatusValidator } from "./lib/constants";
import { adminQueryV, authedQueryV } from "./lib/functions";

const dnsRecordValidator = v.object({
  record: v.optional(v.string()),
  name: v.string(),
  type: v.string(),
  value: v.string(),
  priority: v.optional(v.number()),
  ttl: v.optional(v.string()),
  status: v.optional(v.string()),
});

// --- Resend config (singleton) ---

// Any authed user: is email configured on this instance? (UI gating.)
export const isConfigured = authedQueryV({
  args: {},
  handler: async (ctx) => {
    const config = await ctx.db.query("resendConfig").first();
    return config !== null;
  },
});

// Admin: masked config details for the settings UI (never the raw secrets).
export const getConfig = adminQueryV({
  args: {},
  handler: async (ctx) => {
    const config = await ctx.db.query("resendConfig").first();
    if (!config) return { configured: false as const };
    return {
      configured: true as const,
      apiKeyMasked: config.apiKeyMasked ?? null,
      hasWebhookSecret: Boolean(config.webhookSecretCipher),
      fromDefaultName: config.fromDefaultName ?? null,
      updatedAt: config.updatedAt,
    };
  },
});

// Internal: full row (with ciphertext) for Node actions to decrypt.
export const getConfigInternal = internalQuery({
  args: {},
  handler: async (ctx) => ctx.db.query("resendConfig").first(),
});

// Internal: upsert the singleton. Webhook-secret fields are only overwritten when
// all three are supplied (so saving just the API key leaves the secret intact).
export const storeConfig = internalMutation({
  args: {
    apiKeyCipher: v.string(),
    apiKeyIv: v.string(),
    apiKeyTag: v.string(),
    apiKeyMasked: v.string(),
    webhookSecretCipher: v.optional(v.string()),
    webhookSecretIv: v.optional(v.string()),
    webhookSecretTag: v.optional(v.string()),
    fromDefaultName: v.optional(v.string()),
    updatedBy: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("resendConfig").first();
    const now = Date.now();
    const patch: Record<string, unknown> = {
      apiKeyCipher: args.apiKeyCipher,
      apiKeyIv: args.apiKeyIv,
      apiKeyTag: args.apiKeyTag,
      apiKeyMasked: args.apiKeyMasked,
      updatedBy: args.updatedBy,
      updatedAt: now,
    };
    if (args.fromDefaultName !== undefined) {
      patch.fromDefaultName = args.fromDefaultName;
    }
    if (
      args.webhookSecretCipher &&
      args.webhookSecretIv &&
      args.webhookSecretTag
    ) {
      patch.webhookSecretCipher = args.webhookSecretCipher;
      patch.webhookSecretIv = args.webhookSecretIv;
      patch.webhookSecretTag = args.webhookSecretTag;
    }
    if (existing) {
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert("resendConfig", {
        apiKeyCipher: args.apiKeyCipher,
        apiKeyIv: args.apiKeyIv,
        apiKeyTag: args.apiKeyTag,
        apiKeyMasked: args.apiKeyMasked,
        webhookSecretCipher: args.webhookSecretCipher,
        webhookSecretIv: args.webhookSecretIv,
        webhookSecretTag: args.webhookSecretTag,
        fromDefaultName: args.fromDefaultName,
        updatedBy: args.updatedBy,
        updatedAt: now,
      });
    }
  },
});

// --- Domains ---

export const listDomains = adminQueryV({
  args: {},
  handler: async (ctx) =>
    (await ctx.db.query("domains").collect()).sort(
      (a, b) => b.createdAt - a.createdAt,
    ),
});

// Any authed user: the verified domain names they can claim addresses under.
export const verifiedDomains = authedQueryV({
  args: {},
  handler: async (ctx) =>
    (
      await ctx.db
        .query("domains")
        .withIndex("by_status", (q) => q.eq("status", "verified"))
        .collect()
    ).map((d) => d.domain),
});

export const getDomainInternal = internalQuery({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => ctx.db.get(args.domainId),
});

// Internal: the set of domains this instance manages. Used to filter inbound —
// Resend fans every account webhook to ALL endpoints with no per-domain filter,
// so we must ignore mail for domains that aren't ours.
export const getManagedDomains = internalQuery({
  args: {},
  handler: async (ctx) =>
    (await ctx.db.query("domains").collect()).map((d) =>
      d.domain.toLowerCase(),
    ),
});

export const insertDomain = internalMutation({
  args: {
    domain: v.string(),
    resendDomainId: v.string(),
    status: domainStatusValidator,
    dnsRecords: v.array(dnsRecordValidator),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("domains")
      .withIndex("by_domain", (q) => q.eq("domain", args.domain))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        resendDomainId: args.resendDomainId,
        status: args.status,
        dnsRecords: args.dnsRecords,
      });
      return existing._id;
    }
    return ctx.db.insert("domains", {
      domain: args.domain,
      resendDomainId: args.resendDomainId,
      status: args.status,
      dnsRecords: args.dnsRecords,
      createdAt: Date.now(),
    });
  },
});

export const updateDomain = internalMutation({
  args: {
    domainId: v.id("domains"),
    status: domainStatusValidator,
    dnsRecords: v.optional(v.array(dnsRecordValidator)),
  },
  handler: async (ctx, args) => {
    const patch: Record<string, unknown> = { status: args.status };
    if (args.dnsRecords) patch.dnsRecords = args.dnsRecords;
    await ctx.db.patch(args.domainId, patch);
  },
});

export const deleteDomain = internalMutation({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.domainId);
  },
});
