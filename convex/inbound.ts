"use node";

import type { GenericActionCtx } from "convex/server";
import { v } from "convex/values";
import sanitizeHtml from "sanitize-html";
import { Webhook } from "svix";
import { internal } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { decrypt } from "./lib/crypto";

type Json = Record<string, unknown>;
type ActionCtx = GenericActionCtx<DataModel>;
const RESEND_API = "https://api.resend.com";

const str = (x: unknown): string => (x == null ? "" : String(x));

// Sanitize attacker-controlled inbound HTML before it is ever stored/rendered.
function sanitize(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2"]),
    allowedAttributes: {
      a: ["href", "name", "target", "rel"],
      img: ["src", "alt", "width", "height"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: { img: ["http", "https", "data"] },
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: { ...attribs, target: "_blank", rel: "noopener noreferrer" },
      }),
    },
  });
}

function parseAddress(input: unknown): { email: string; name?: string } {
  if (input && typeof input === "object") {
    const o = input as Json;
    return {
      email: str(o.email).toLowerCase(),
      name: o.name ? str(o.name) : undefined,
    };
  }
  const s = str(input).trim();
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m)
    return { email: m[2].trim().toLowerCase(), name: m[1].trim() || undefined };
  return { email: s.toLowerCase() };
}

function normalizeRecipients(to: unknown): string[] {
  const arr = Array.isArray(to) ? to : to == null ? [] : [to];
  return arr.map((x) => parseAddress(x).email).filter(Boolean);
}

function splitAddress(
  email: string,
): { prefix: string; domain: string } | null {
  const at = email.lastIndexOf("@");
  if (at <= 0) return null;
  return {
    prefix: email.slice(0, at).toLowerCase(),
    domain: email.slice(at + 1).toLowerCase(),
  };
}

function headerValue(headers: unknown, name: string): string | undefined {
  const lower = name.toLowerCase();
  if (Array.isArray(headers)) {
    for (const h of headers) {
      const o = h as Json;
      if (str(o.name).toLowerCase() === lower) return str(o.value);
    }
  } else if (headers && typeof headers === "object") {
    for (const [k, val] of Object.entries(headers as Json)) {
      if (k.toLowerCase() === lower) return str(val);
    }
  }
  return undefined;
}

type AuthVerdict = "pass" | "fail" | "neutral" | "none";
function verdict(section: string | undefined, key: string): AuthVerdict {
  if (!section) return "none";
  const m = section.match(new RegExp(`${key}=(\\w+)`, "i"));
  if (!m) return "none";
  const val = m[1].toLowerCase();
  if (val === "pass" || val === "fail" || val === "neutral" || val === "none") {
    return val;
  }
  return "neutral";
}
function parseAuthResults(headers: unknown) {
  const ar = headerValue(headers, "Authentication-Results");
  return {
    spf: verdict(ar, "spf"),
    dkim: verdict(ar, "dkim"),
    dmarc: verdict(ar, "dmarc"),
  };
}

async function resendGet(apiKey: string, path: string): Promise<Json> {
  const res = await fetch(`${RESEND_API}${path}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok)
    throw new Error(`Resend receiving fetch failed (${res.status}).`);
  return (await res.json()) as Json;
}

async function processReceived(ctx: ActionCtx, apiKey: string, data: Json) {
  const emailId = str(data.email_id || data.id);
  if (!emailId) return;

  let full: Json;
  try {
    full = await resendGet(apiKey, `/emails/receiving/${emailId}`);
  } catch {
    return;
  }

  const allRecipients = normalizeRecipients(full.to ?? data.to);
  const from = parseAddress(full.from ?? data.from);
  const subject = str(full.subject ?? data.subject);

  // Resend fires every account webhook for ALL domains (no per-domain filter),
  // so first keep only recipients on a domain THIS instance manages. If none,
  // the event belongs to another app on the same Resend account — ignore it.
  const managed = new Set(
    await ctx.runQuery(internal.resendConfig.getManagedDomains, {}),
  );
  const managedRecipients = allRecipients.filter((r) => {
    const parts = splitAddress(r);
    return parts !== null && managed.has(parts.domain);
  });
  if (managedRecipients.length === 0) return;

  // Route to the first managed recipient that maps to an owned address.
  let ownerUserId: string | null = null;
  let toAddress = managedRecipients[0];
  for (const rcpt of managedRecipients) {
    const parts = splitAddress(rcpt);
    if (!parts) continue;
    const owner = await ctx.runQuery(internal.addresses.ownerOf, parts);
    if (owner) {
      ownerUserId = owner.ownerUserId;
      toAddress = rcpt;
      break;
    }
  }

  if (!ownerUserId) {
    await ctx.runMutation(internal.messages.recordUnmatched, {
      toAddress,
      fromEmail: from.email,
      subject: subject || undefined,
      resendEmailId: emailId,
    });
    return;
  }

  const headers = full.headers;
  const messageId =
    str(full.message_id ?? headerValue(headers, "Message-ID")) || undefined;
  const inReplyTo = headerValue(headers, "In-Reply-To") || undefined;
  const bodyText = full.text ? str(full.text) : undefined;
  const bodyHtml = full.html ? sanitize(str(full.html)) : undefined;
  const snippet = bodyText ? bodyText.slice(0, 140) : undefined;

  let threadId: string | undefined;
  if (inReplyTo) {
    const t = await ctx.runQuery(internal.messages.threadIdFor, { inReplyTo });
    threadId = t ?? undefined;
  }
  if (!threadId) threadId = messageId;

  const messageDbId = await ctx.runMutation(internal.messages.insertInbound, {
    recipientUserId: ownerUserId,
    fromEmail: from.email,
    fromName: from.name,
    toAddress,
    subject: subject || "(no subject)",
    bodyHtml,
    bodyText,
    snippet,
    messageId,
    inReplyTo,
    threadId,
    resendMessageId: emailId,
    authResults: parseAuthResults(headers),
  });

  const attachments = Array.isArray(full.attachments) ? full.attachments : [];
  for (const att of attachments) {
    try {
      const a = att as Json;
      const attId = str(a.id);
      if (!attId) continue;
      const meta = await resendGet(
        apiKey,
        `/emails/receiving/${emailId}/attachments/${attId}`,
      );
      const url = str(meta.download_url);
      if (!url) continue;
      const bytesRes = await fetch(url);
      if (!bytesRes.ok) continue;
      const blob = await bytesRes.blob();
      const storageId = await ctx.storage.store(blob);
      await ctx.runMutation(internal.messages.addAttachment, {
        messageId: messageDbId,
        storageId,
        filename: str(a.filename) || "attachment",
        contentType: str(a.content_type) || "application/octet-stream",
        sizeBytes: blob.size,
        contentId: a.content_id ? str(a.content_id) : undefined,
      });
    } catch {
      // Skip a bad attachment; never block the message.
    }
  }
}

// Verify + process a Resend webhook (both inbound mail and delivery events).
// Called by the /resend-webhook HTTP action.
export const handleWebhook = internalAction({
  args: {
    body: v.string(),
    svixId: v.string(),
    svixTimestamp: v.string(),
    svixSignature: v.string(),
  },
  handler: async (ctx, args) => {
    const config = await ctx.runQuery(
      internal.resendConfig.getConfigInternal,
      {},
    );
    if (!config) return { ok: false, status: 503 };
    if (
      !config.webhookSecretCipher ||
      !config.webhookSecretIv ||
      !config.webhookSecretTag
    ) {
      // No webhook secret configured — cannot verify, so refuse.
      return { ok: false, status: 400 };
    }
    const secret = decrypt({
      cipher: config.webhookSecretCipher,
      iv: config.webhookSecretIv,
      tag: config.webhookSecretTag,
    });

    let event: Json;
    try {
      event = new Webhook(secret).verify(args.body, {
        "svix-id": args.svixId,
        "svix-timestamp": args.svixTimestamp,
        "svix-signature": args.svixSignature,
      }) as Json;
    } catch {
      return { ok: false, status: 401 };
    }

    const type = str(event.type);
    const data = (event.data ?? {}) as Json;

    if (type === "email.received") {
      const apiKey = decrypt({
        cipher: config.apiKeyCipher,
        iv: config.apiKeyIv,
        tag: config.apiKeyTag,
      });
      await processReceived(ctx, apiKey, data);
    } else if (type.startsWith("email.")) {
      const emailId = str(data.email_id || data.id);
      if (emailId) {
        const status =
          type === "email.delivered"
            ? "delivered"
            : type === "email.bounced"
              ? "bounced"
              : type === "email.complained"
                ? "complained"
                : type === "email.sent"
                  ? "sent"
                  : "queued";
        await ctx.runMutation(internal.messages.recordDelivery, {
          emailId,
          direction: "outbound",
          status,
        });
      }
    }
    return { ok: true, status: 200 };
  },
});
