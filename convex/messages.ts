import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery } from "./_generated/server";
import {
  authResultsValidator,
  deliveryStatusValidator,
  messageDirectionValidator,
  pendingSendStatusValidator,
} from "./lib/constants";
import { appError, ERROR_CODES } from "./lib/errors";
import { authedMutationV, authedQueryV } from "./lib/functions";

const attachmentInput = v.object({
  storageId: v.id("_storage"),
  filename: v.string(),
  contentType: v.string(),
});

// --- Internal writes/reads used by the inbound + outbound pipelines ---

// Resolve the thread a reply belongs to: if its In-Reply-To matches a known
// message, inherit that message's thread; otherwise the caller starts a new one.
export const threadIdFor = internalQuery({
  args: { inReplyTo: v.string() },
  handler: async (ctx, args) => {
    const parent = await ctx.db
      .query("messages")
      .withIndex("by_messageId", (q) => q.eq("messageId", args.inReplyTo))
      .first();
    return parent?.threadId ?? parent?.messageId ?? null;
  },
});

export const insertInbound = internalMutation({
  args: {
    recipientUserId: v.string(),
    fromEmail: v.string(),
    fromName: v.optional(v.string()),
    toAddress: v.string(),
    cc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyHtml: v.optional(v.string()),
    bodyText: v.optional(v.string()),
    snippet: v.optional(v.string()),
    messageId: v.optional(v.string()),
    inReplyTo: v.optional(v.string()),
    threadId: v.optional(v.string()),
    resendMessageId: v.optional(v.string()),
    authResults: v.optional(authResultsValidator),
  },
  handler: async (ctx, args) =>
    ctx.db.insert("messages", {
      ...args,
      direction: "inbound",
      createdAt: Date.now(),
    }),
});

export const addAttachment = internalMutation({
  args: {
    messageId: v.id("messages"),
    storageId: v.id("_storage"),
    filename: v.string(),
    contentType: v.string(),
    sizeBytes: v.number(),
    inline: v.optional(v.boolean()),
    contentId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("messageAttachments", args);
  },
});

export const recordUnmatched = internalMutation({
  args: {
    toAddress: v.string(),
    fromEmail: v.string(),
    subject: v.optional(v.string()),
    resendEmailId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("unmatchedInbound", {
      ...args,
      receivedAt: Date.now(),
    });
  },
});

// Upsert a Resend delivery-event record (keyed by Resend emailId).
export const recordDelivery = internalMutation({
  args: {
    emailId: v.string(),
    direction: messageDirectionValidator,
    status: deliveryStatusValidator,
    toAddress: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("emailRecords")
      .withIndex("by_emailId", (q) => q.eq("emailId", args.emailId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        status: args.status,
        lastEventAt: now,
      });
      return;
    }
    await ctx.db.insert("emailRecords", {
      emailId: args.emailId,
      direction: args.direction,
      status: args.status,
      toAddress: args.toAddress,
      lastEventAt: now,
      createdAt: now,
    });
  },
});

// --- Outbound send + undo-send ---

// Enqueue a send, scheduled after the user's undo window. Returns the queue id
// so the client can offer "Undo" until it fires.
export const enqueueSend = authedMutationV({
  args: {
    from: v.string(),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyHtml: v.string(),
    attachments: v.optional(v.array(attachmentInput)),
    inReplyToMessageId: v.optional(v.id("messages")),
  },
  handler: async (ctx, args) => {
    const from = args.from.trim().toLowerCase();
    const at = from.lastIndexOf("@");
    if (at <= 0)
      throw appError(ERROR_CODES.INVALID_INPUT, "Invalid from address.");
    const prefix = from.slice(0, at);
    const domain = from.slice(at + 1);
    const owned = await ctx.db
      .query("addresses")
      .withIndex("by_owner", (q) => q.eq("ownerUserId", ctx.userId))
      .collect();
    if (!owned.some((a) => a.prefix === prefix && a.domain === domain)) {
      throw appError(
        ERROR_CODES.FORBIDDEN,
        "You can only send from an address you own.",
      );
    }
    if (args.to.length === 0) {
      throw appError(ERROR_CODES.INVALID_INPUT, "Add at least one recipient.");
    }

    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
      .unique();
    const undoSeconds = Math.min(
      30,
      Math.max(0, profile?.settings?.undoSendSeconds ?? 10),
    );
    const now = Date.now();

    const pendingSendId = await ctx.db.insert("pendingSends", {
      ownerUserId: ctx.userId,
      fromAddress: from,
      to: args.to,
      cc: args.cc,
      bcc: args.bcc,
      subject: args.subject,
      bodyHtml: args.bodyHtml,
      attachments: args.attachments,
      inReplyToMessageId: args.inReplyToMessageId,
      sendAt: now + undoSeconds * 1000,
      status: "pending",
    });
    const scheduledFnId = await ctx.scheduler.runAfter(
      undoSeconds * 1000,
      internal.outbound.performSend,
      { pendingSendId },
    );
    await ctx.db.patch(pendingSendId, { scheduledFnId });
    return { pendingSendId, undoSeconds };
  },
});

// Cancel a still-pending send within its undo window.
export const cancelSend = authedMutationV({
  args: { pendingSendId: v.id("pendingSends") },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.pendingSendId);
    if (!row || row.ownerUserId !== ctx.userId) {
      throw appError(ERROR_CODES.NOT_FOUND, "Not found.");
    }
    if (row.status !== "pending") return { cancelled: false };
    if (row.scheduledFnId) await ctx.scheduler.cancel(row.scheduledFnId);
    await ctx.db.patch(args.pendingSendId, { status: "cancelled" });
    return { cancelled: true };
  },
});

export const getPendingSend = internalQuery({
  args: { pendingSendId: v.id("pendingSends") },
  handler: async (ctx, args) => ctx.db.get(args.pendingSendId),
});

export const markPendingStatus = internalMutation({
  args: {
    pendingSendId: v.id("pendingSends"),
    status: pendingSendStatusValidator,
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.pendingSendId, { status: args.status });
  },
});

// Parent message context for a reply (RFC threading headers + thread id).
export const getMessageBrief = internalQuery({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const m = await ctx.db.get(args.messageId);
    return m
      ? {
          messageId: m.messageId ?? null,
          threadId: m.threadId ?? null,
          subject: m.subject,
          fromEmail: m.fromEmail,
        }
      : null;
  },
});

export const insertOutbound = internalMutation({
  args: {
    recipientUserId: v.string(),
    fromEmail: v.string(),
    toAddress: v.string(),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyHtml: v.optional(v.string()),
    bodyText: v.optional(v.string()),
    snippet: v.optional(v.string()),
    messageId: v.optional(v.string()),
    inReplyTo: v.optional(v.string()),
    threadId: v.optional(v.string()),
    resendMessageId: v.optional(v.string()),
    attachments: v.optional(
      v.array(
        v.object({
          storageId: v.id("_storage"),
          filename: v.string(),
          contentType: v.string(),
          sizeBytes: v.number(),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const { attachments, ...msg } = args;
    const id = await ctx.db.insert("messages", {
      ...msg,
      direction: "outbound",
      readAt: Date.now(),
      createdAt: Date.now(),
    });
    for (const a of attachments ?? []) {
      await ctx.db.insert("messageAttachments", { messageId: id, ...a });
    }
    return id;
  },
});

// --- Reading (inbox list + thread view) ---

// The signed-in user's inbox: inbound, not archived, not trashed, newest first.
export const listInbox = authedQueryV({
  args: {},
  handler: async (ctx) => {
    const msgs = await ctx.db
      .query("messages")
      .withIndex("by_recipient_and_direction", (q) =>
        q.eq("recipientUserId", ctx.userId).eq("direction", "inbound"),
      )
      .order("desc")
      .collect();
    return msgs
      .filter((m) => !m.trashedAt && !m.archivedAt)
      .map((m) => ({
        _id: m._id,
        fromEmail: m.fromEmail,
        fromName: m.fromName,
        toAddress: m.toAddress,
        subject: m.subject,
        snippet: m.snippet,
        createdAt: m.createdAt,
        readAt: m.readAt,
        starred: m.starred,
        authResults: m.authResults,
        threadId: m.threadId,
      }));
  },
});

// A full conversation (all of the user's messages sharing the anchor's thread),
// oldest first, with attachment download URLs resolved.
export const getThread = authedQueryV({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const anchor = await ctx.db.get(args.messageId);
    if (!anchor || anchor.recipientUserId !== ctx.userId) {
      throw appError(ERROR_CODES.NOT_FOUND, "Message not found.");
    }
    const raw = anchor.threadId
      ? (
          await ctx.db
            .query("messages")
            .withIndex("by_thread", (q) => q.eq("threadId", anchor.threadId))
            .collect()
        ).filter((m) => m.recipientUserId === ctx.userId)
      : [anchor];
    raw.sort((a, b) => a.createdAt - b.createdAt);

    return Promise.all(
      raw.map(async (m) => {
        const atts = await ctx.db
          .query("messageAttachments")
          .withIndex("by_message", (q) => q.eq("messageId", m._id))
          .collect();
        const attachments = await Promise.all(
          atts.map(async (a) => ({
            _id: a._id,
            filename: a.filename,
            contentType: a.contentType,
            sizeBytes: a.sizeBytes,
            url: await ctx.storage.getUrl(a.storageId),
          })),
        );
        return { ...m, attachments };
      }),
    );
  },
});

export const markRead = authedMutationV({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const m = await ctx.db.get(args.messageId);
    if (!m || m.recipientUserId !== ctx.userId) return;
    if (!m.readAt) await ctx.db.patch(args.messageId, { readAt: Date.now() });
  },
});

export const toggleStar = authedMutationV({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const m = await ctx.db.get(args.messageId);
    if (!m || m.recipientUserId !== ctx.userId) return;
    await ctx.db.patch(args.messageId, { starred: !m.starred });
  },
});

// --- Organize: folders, archive, trash, labels, bulk ---

const folderValidator = v.union(
  v.literal("inbox"),
  v.literal("sent"),
  v.literal("starred"),
  v.literal("archived"),
  v.literal("trash"),
);

export const listFolder = authedQueryV({
  args: { folder: folderValidator },
  handler: async (ctx, args) => {
    const collect = async () => {
      if (args.folder === "inbox") {
        return (
          await ctx.db
            .query("messages")
            .withIndex("by_recipient_and_direction", (q) =>
              q.eq("recipientUserId", ctx.userId).eq("direction", "inbound"),
            )
            .order("desc")
            .collect()
        ).filter((m) => !m.trashedAt && !m.archivedAt);
      }
      if (args.folder === "sent") {
        return (
          await ctx.db
            .query("messages")
            .withIndex("by_recipient_and_direction", (q) =>
              q.eq("recipientUserId", ctx.userId).eq("direction", "outbound"),
            )
            .order("desc")
            .collect()
        ).filter((m) => !m.trashedAt);
      }
      const all = await ctx.db
        .query("messages")
        .withIndex("by_recipient", (q) => q.eq("recipientUserId", ctx.userId))
        .order("desc")
        .collect();
      if (args.folder === "starred") {
        return all.filter((m) => m.starred && !m.trashedAt);
      }
      if (args.folder === "archived") {
        return all.filter((m) => m.archivedAt && !m.trashedAt);
      }
      return all.filter((m) => m.trashedAt);
    };
    const rows = await collect();
    return rows.map((m) => ({
      _id: m._id,
      direction: m.direction,
      fromEmail: m.fromEmail,
      fromName: m.fromName,
      toAddress: m.toAddress,
      subject: m.subject,
      snippet: m.snippet,
      createdAt: m.createdAt,
      readAt: m.readAt,
      starred: m.starred,
      authResults: m.authResults,
      threadId: m.threadId,
      labelIds: m.labelIds,
    }));
  },
});

export const archive = authedMutationV({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const m = await ctx.db.get(args.messageId);
    if (!m || m.recipientUserId !== ctx.userId) return;
    await ctx.db.patch(args.messageId, { archivedAt: Date.now() });
  },
});

export const trash = authedMutationV({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const m = await ctx.db.get(args.messageId);
    if (!m || m.recipientUserId !== ctx.userId) return;
    await ctx.db.patch(args.messageId, { trashedAt: Date.now() });
  },
});

export const restore = authedMutationV({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const m = await ctx.db.get(args.messageId);
    if (!m || m.recipientUserId !== ctx.userId) return;
    await ctx.db.patch(args.messageId, {
      trashedAt: undefined,
      archivedAt: undefined,
    });
  },
});

export const setLabels = authedMutationV({
  args: { messageId: v.id("messages"), labelIds: v.array(v.id("labels")) },
  handler: async (ctx, args) => {
    const m = await ctx.db.get(args.messageId);
    if (!m || m.recipientUserId !== ctx.userId) {
      throw appError(ERROR_CODES.NOT_FOUND, "Message not found.");
    }
    await ctx.db.patch(args.messageId, { labelIds: args.labelIds });
  },
});

export const bulkAction = authedMutationV({
  args: {
    messageIds: v.array(v.id("messages")),
    action: v.union(
      v.literal("archive"),
      v.literal("trash"),
      v.literal("restore"),
      v.literal("read"),
      v.literal("unread"),
      v.literal("star"),
      v.literal("unstar"),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    for (const id of args.messageIds) {
      const m = await ctx.db.get(id);
      if (!m || m.recipientUserId !== ctx.userId) continue;
      switch (args.action) {
        case "archive":
          await ctx.db.patch(id, { archivedAt: now });
          break;
        case "trash":
          await ctx.db.patch(id, { trashedAt: now });
          break;
        case "restore":
          await ctx.db.patch(id, {
            trashedAt: undefined,
            archivedAt: undefined,
          });
          break;
        case "read":
          await ctx.db.patch(id, { readAt: now });
          break;
        case "unread":
          await ctx.db.patch(id, { readAt: undefined });
          break;
        case "star":
          await ctx.db.patch(id, { starred: true });
          break;
        case "unstar":
          await ctx.db.patch(id, { starred: false });
          break;
      }
    }
  },
});

// Cron: permanently delete mail trashed longer than `olderThanDays`.
export const purgeTrashed = internalMutation({
  args: { olderThanDays: v.number() },
  handler: async (ctx, args) => {
    const cutoff = Date.now() - args.olderThanDays * 86_400_000;
    const all = await ctx.db.query("messages").collect();
    for (const m of all) {
      if (m.trashedAt && m.trashedAt < cutoff) {
        const atts = await ctx.db
          .query("messageAttachments")
          .withIndex("by_message", (q) => q.eq("messageId", m._id))
          .collect();
        for (const a of atts) {
          await ctx.storage.delete(a.storageId);
          await ctx.db.delete(a._id);
        }
        await ctx.db.delete(m._id);
      }
    }
  },
});

// --- Search ---

// Full-text search with Gmail-style operators: from: to: is:unread
// has:attachment label:<name>, plus free text over subject + body.
export const search = authedQueryV({
  args: { query: v.string() },
  handler: async (ctx, args) => {
    const raw = args.query.trim();
    if (!raw) return [];

    let isUnread = false;
    let hasAttachment = false;
    let fromFilter: string | undefined;
    let toFilter: string | undefined;
    let labelFilter: string | undefined;
    const textTokens: string[] = [];
    for (const t of raw.split(/\s+/)) {
      const lower = t.toLowerCase();
      if (lower === "is:unread") isUnread = true;
      else if (lower === "has:attachment") hasAttachment = true;
      else if (lower.startsWith("from:")) fromFilter = t.slice(5).toLowerCase();
      else if (lower.startsWith("to:")) toFilter = t.slice(3).toLowerCase();
      else if (lower.startsWith("label:"))
        labelFilter = t.slice(6).toLowerCase();
      else textTokens.push(t);
    }
    const text = textTokens.join(" ").trim();

    const dedup = new Map<string, Doc<"messages">>();
    if (text) {
      const [byBody, bySubject] = await Promise.all([
        ctx.db
          .query("messages")
          .withSearchIndex("search_body", (q) =>
            q.search("bodyText", text).eq("recipientUserId", ctx.userId),
          )
          .take(50),
        ctx.db
          .query("messages")
          .withSearchIndex("search_subject", (q) =>
            q.search("subject", text).eq("recipientUserId", ctx.userId),
          )
          .take(50),
      ]);
      for (const m of [...byBody, ...bySubject]) dedup.set(m._id, m);
    } else {
      const all = await ctx.db
        .query("messages")
        .withIndex("by_recipient", (q) => q.eq("recipientUserId", ctx.userId))
        .order("desc")
        .take(200);
      for (const m of all) dedup.set(m._id, m);
    }

    let results = [...dedup.values()].filter((m) => m && !m.trashedAt);
    if (isUnread) results = results.filter((m) => !m.readAt);
    if (fromFilter) {
      results = results.filter((m) =>
        m.fromEmail.toLowerCase().includes(fromFilter),
      );
    }
    if (toFilter) {
      results = results.filter((m) =>
        m.toAddress.toLowerCase().includes(toFilter),
      );
    }
    if (labelFilter) {
      const labels = await ctx.db
        .query("labels")
        .withIndex("by_owner", (q) => q.eq("ownerUserId", ctx.userId))
        .collect();
      const ids = new Set(
        labels
          .filter((l) => l.name.toLowerCase().includes(labelFilter))
          .map((l) => l._id),
      );
      results = results.filter((m) =>
        (m.labelIds ?? []).some((id) => ids.has(id)),
      );
    }
    if (hasAttachment) {
      const kept = [];
      for (const m of results) {
        const att = await ctx.db
          .query("messageAttachments")
          .withIndex("by_message", (q) => q.eq("messageId", m._id))
          .first();
        if (att) kept.push(m);
      }
      results = kept;
    }

    results.sort((a, b) => b.createdAt - a.createdAt);
    return results.slice(0, 100).map((m) => ({
      _id: m._id,
      direction: m.direction,
      fromEmail: m.fromEmail,
      fromName: m.fromName,
      toAddress: m.toAddress,
      subject: m.subject,
      snippet: m.snippet,
      createdAt: m.createdAt,
      readAt: m.readAt,
      starred: m.starred,
      authResults: m.authResults,
      threadId: m.threadId,
      labelIds: m.labelIds,
    }));
  },
});
