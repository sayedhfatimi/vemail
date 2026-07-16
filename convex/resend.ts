"use node";

import type { GenericActionCtx } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { action } from "./_generated/server";
import type { DomainStatus } from "./lib/constants";
import { decrypt, encrypt, maskSecret } from "./lib/crypto";
import { appError, ERROR_CODES } from "./lib/errors";
import { getAuthedUserId } from "./lib/owner";

const RESEND_API = "https://api.resend.com";

type ActionCtx = GenericActionCtx<DataModel>;

async function assertAdmin(ctx: ActionCtx): Promise<string> {
  const userId = await getAuthedUserId(ctx);
  if (!userId) throw appError(ERROR_CODES.UNAUTHENTICATED, "Sign in required.");
  const role = await ctx.runQuery(internal.profiles.getRole, { userId });
  if (role !== "admin") {
    throw appError(ERROR_CODES.FORBIDDEN, "Admin access required.");
  }
  return userId;
}

type Json = Record<string, unknown>;

async function resendFetch(
  apiKey: string,
  path: string,
  init?: RequestInit,
): Promise<Json> {
  const res = await fetch(`${RESEND_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  const json = (text ? JSON.parse(text) : {}) as Json;
  if (!res.ok) {
    const errObj = json.error as Json | undefined;
    const message =
      json.message ?? errObj?.message ?? `Resend API error (${res.status}).`;
    throw appError(ERROR_CODES.INVALID_INPUT, String(message));
  }
  return json;
}

async function getApiKey(ctx: ActionCtx): Promise<string> {
  const config = await ctx.runQuery(
    internal.resendConfig.getConfigInternal,
    {},
  );
  if (!config) {
    throw appError(
      ERROR_CODES.FEATURE_DISABLED,
      "Resend is not configured yet.",
    );
  }
  return decrypt({
    cipher: config.apiKeyCipher,
    iv: config.apiKeyIv,
    tag: config.apiKeyTag,
  });
}

function mapStatus(resendStatus: string | undefined): DomainStatus {
  if (resendStatus === "verified") return "verified";
  if (resendStatus === "failed" || resendStatus === "temporary_failure") {
    return "failed";
  }
  return "pending";
}

function mapRecords(records: Json[] | undefined) {
  if (!Array.isArray(records)) return [];
  return records.map((r) => ({
    record: r.record ? String(r.record) : undefined,
    name: String(r.name ?? ""),
    type: String(r.type ?? ""),
    value: String(r.value ?? ""),
    priority: typeof r.priority === "number" ? r.priority : undefined,
    ttl: r.ttl != null ? String(r.ttl) : undefined,
    status: r.status ? String(r.status) : undefined,
  }));
}

// Admin: save (encrypt) the Resend API key + optional webhook secret. Validates
// the key against Resend before storing it.
export const saveConfig = action({
  args: {
    apiKey: v.string(),
    webhookSecret: v.optional(v.string()),
    fromDefaultName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await assertAdmin(ctx);
    const apiKey = args.apiKey.trim();
    if (!apiKey)
      throw appError(ERROR_CODES.INVALID_INPUT, "Enter your Resend API key.");

    // Confirm the key works before persisting it.
    await resendFetch(apiKey, "/domains");

    const sealedKey = encrypt(apiKey);
    const webhookSecret = args.webhookSecret?.trim();
    const sealedSecret = webhookSecret ? encrypt(webhookSecret) : undefined;

    await ctx.runMutation(internal.resendConfig.storeConfig, {
      apiKeyCipher: sealedKey.cipher,
      apiKeyIv: sealedKey.iv,
      apiKeyTag: sealedKey.tag,
      apiKeyMasked: maskSecret(apiKey),
      webhookSecretCipher: sealedSecret?.cipher,
      webhookSecretIv: sealedSecret?.iv,
      webhookSecretTag: sealedSecret?.tag,
      fromDefaultName: args.fromDefaultName,
      updatedBy: userId,
    });
  },
});

// Admin: add a domain to the shared Resend account, storing the DNS records to
// display for guided setup.
export const addDomain = action({
  args: { domain: v.string() },
  handler: async (ctx, args) => {
    await assertAdmin(ctx);
    const apiKey = await getApiKey(ctx);
    const domain = args.domain.trim().toLowerCase();
    if (!domain.includes(".")) {
      throw appError(ERROR_CODES.INVALID_INPUT, "Enter a valid domain.");
    }
    const json = await resendFetch(apiKey, "/domains", {
      method: "POST",
      body: JSON.stringify({ name: domain }),
    });
    await ctx.runMutation(internal.resendConfig.insertDomain, {
      domain,
      resendDomainId: String(json.id),
      status: mapStatus(json.status as string | undefined),
      dnsRecords: mapRecords(json.records as Json[] | undefined),
    });
  },
});

// Admin: trigger verification + refresh a domain's status and DNS records.
export const refreshDomain = action({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    await assertAdmin(ctx);
    const apiKey = await getApiKey(ctx);
    const row = await ctx.runQuery(internal.resendConfig.getDomainInternal, {
      domainId: args.domainId,
    });
    if (!row) throw appError(ERROR_CODES.NOT_FOUND, "Domain not found.");
    // Ask Resend to (re)check the DNS, then read the latest state.
    await resendFetch(apiKey, `/domains/${row.resendDomainId}/verify`, {
      method: "POST",
    }).catch(() => undefined);
    const json = await resendFetch(apiKey, `/domains/${row.resendDomainId}`);
    await ctx.runMutation(internal.resendConfig.updateDomain, {
      domainId: args.domainId,
      status: mapStatus(json.status as string | undefined),
      dnsRecords: mapRecords(json.records as Json[] | undefined),
    });
  },
});

// Admin: remove a domain from Resend and from vemail.
export const removeDomain = action({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    await assertAdmin(ctx);
    const apiKey = await getApiKey(ctx);
    const row = await ctx.runQuery(internal.resendConfig.getDomainInternal, {
      domainId: args.domainId,
    });
    if (!row) return;
    await resendFetch(apiKey, `/domains/${row.resendDomainId}`, {
      method: "DELETE",
    }).catch(() => undefined);
    await ctx.runMutation(internal.resendConfig.deleteDomain, {
      domainId: args.domainId,
    });
  },
});
