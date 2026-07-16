"use node";

import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { decrypt } from "./lib/crypto";

type Json = Record<string, unknown>;
const RESEND_API = "https://api.resend.com";

function randomHex(n = 16): string {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type AttachmentRecord = {
  storageId: Id<"_storage">;
  filename: string;
  contentType: string;
  sizeBytes: number;
};

// Fires after the undo window. Sends via Resend REST, then records the sent
// message + delivery. No-ops if the send was cancelled.
export const performSend = internalAction({
  args: { pendingSendId: v.id("pendingSends") },
  handler: async (ctx, args) => {
    const row = await ctx.runQuery(internal.messages.getPendingSend, {
      pendingSendId: args.pendingSendId,
    });
    if (!row || row.status !== "pending") return;

    const config = await ctx.runQuery(
      internal.resendConfig.getConfigInternal,
      {},
    );
    if (!config) {
      await ctx.runMutation(internal.messages.markPendingStatus, {
        pendingSendId: args.pendingSendId,
        status: "cancelled",
      });
      return;
    }
    const apiKey = decrypt({
      cipher: config.apiKeyCipher,
      iv: config.apiKeyIv,
      tag: config.apiKeyTag,
    });

    // Threading: inherit the parent's Message-ID + thread when replying.
    let inReplyToHeader: string | undefined;
    let threadId: string | undefined;
    if (row.inReplyToMessageId) {
      const parent = await ctx.runQuery(internal.messages.getMessageBrief, {
        messageId: row.inReplyToMessageId,
      });
      if (parent) {
        inReplyToHeader = parent.messageId ?? undefined;
        threadId = parent.threadId ?? parent.messageId ?? undefined;
      }
    }
    const fromDomain = row.fromAddress.split("@")[1] ?? "localhost";
    const ourMessageId = `<${randomHex()}.${Date.now()}@${fromDomain}>`;
    if (!threadId) threadId = ourMessageId;

    // Attachments → base64 for Resend + metadata for the message record.
    const attachmentsPayload: Json[] = [];
    const attachmentRecords: AttachmentRecord[] = [];
    for (const att of row.attachments ?? []) {
      const blob = await ctx.storage.get(att.storageId);
      if (!blob) continue;
      const buf = Buffer.from(await blob.arrayBuffer());
      attachmentsPayload.push({
        filename: att.filename,
        content: buf.toString("base64"),
      });
      attachmentRecords.push({
        storageId: att.storageId,
        filename: att.filename,
        contentType: att.contentType,
        sizeBytes: buf.length,
      });
    }

    const headers: Json = { "Message-ID": ourMessageId };
    if (inReplyToHeader) {
      headers["In-Reply-To"] = inReplyToHeader;
      headers.References = inReplyToHeader;
    }

    const payload: Json = {
      from: config.fromDefaultName
        ? `${config.fromDefaultName} <${row.fromAddress}>`
        : row.fromAddress,
      to: row.to,
      subject: row.subject,
      html: row.bodyHtml,
      headers,
    };
    if (row.cc?.length) payload.cc = row.cc;
    if (row.bcc?.length) payload.bcc = row.bcc;
    if (attachmentsPayload.length) payload.attachments = attachmentsPayload;

    const res = await fetch(`${RESEND_API}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    const json = (text ? JSON.parse(text) : {}) as Json;
    if (!res.ok) {
      await ctx.runMutation(internal.messages.markPendingStatus, {
        pendingSendId: args.pendingSendId,
        status: "cancelled",
      });
      throw new Error(
        String(json.message ?? `Resend send failed (${res.status}).`),
      );
    }
    const resendMessageId = String(json.id ?? "");

    const bodyText = htmlToText(row.bodyHtml);
    await ctx.runMutation(internal.messages.insertOutbound, {
      recipientUserId: row.ownerUserId,
      fromEmail: row.fromAddress,
      toAddress: row.to[0] ?? "",
      cc: row.cc,
      bcc: row.bcc,
      subject: row.subject,
      bodyHtml: row.bodyHtml,
      bodyText,
      snippet: bodyText.slice(0, 140),
      messageId: ourMessageId,
      inReplyTo: inReplyToHeader,
      threadId,
      resendMessageId,
      attachments: attachmentRecords,
    });
    if (resendMessageId) {
      await ctx.runMutation(internal.messages.recordDelivery, {
        emailId: resendMessageId,
        direction: "outbound",
        status: "sent",
        toAddress: row.to[0],
      });
    }
    await ctx.runMutation(internal.messages.markPendingStatus, {
      pendingSendId: args.pendingSendId,
      status: "sent",
    });
  },
});
