"use client";

import { useMutation, useQuery } from "convex/react";
import { format } from "date-fns";
import {
  Archive,
  ArrowLeft,
  Download,
  Forward,
  Loader2,
  Reply,
  ReplyAll,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  MessageComposer,
  type ReplyContext,
} from "@/components/compose/message-composer";
import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { MessageBody } from "./message-body";
import { TrustBadge } from "./trust-badge";

function stripRe(s: string): string {
  return s.replace(/^\s*(re|fwd?):\s*/i, "").trim();
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function ThreadView({ messageId }: { messageId: Id<"messages"> }) {
  const router = useRouter();
  const thread = useQuery(api.messages.getThread, { messageId });
  const profile = useQuery(api.profiles.getMine);
  const labels = useQuery(api.labels.listMine);
  const markRead = useMutation(api.messages.markRead);
  const bulk = useMutation(api.messages.bulkAction);
  const setLabels = useMutation(api.messages.setLabels);
  const [compose, setCompose] = useState<ReplyContext | null>(null);

  const blockRemote = profile?.settings?.blockRemoteImages ?? true;

  useEffect(() => {
    if (!thread) return;
    for (const m of thread) {
      if (m.direction === "inbound" && !m.readAt) {
        markRead({ messageId: m._id }).catch(() => {});
      }
    }
  }, [thread, markRead]);

  if (thread === undefined) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (thread.length === 0) {
    return (
      <div className="py-16 text-center text-muted-foreground text-sm">
        Message not found.
      </div>
    );
  }

  const last = thread[thread.length - 1];
  const anchor = thread.find((m) => m._id === messageId) ?? thread[0];
  const anchorLabels = new Set(anchor.labelIds ?? []);
  const threadIds = thread.map((m) => m._id);

  const baseSubject = stripRe(last.subject);
  const myAddress =
    last.direction === "inbound" ? last.toAddress : last.fromEmail;
  const otherParty =
    last.direction === "inbound" ? last.fromEmail : last.toAddress;
  const quotedHtml = (() => {
    const who = escapeHtml(last.fromName || last.fromEmail);
    const when = format(last.createdAt, "PPp");
    const body =
      last.bodyHtml ??
      (last.bodyText
        ? `<p>${escapeHtml(last.bodyText).replace(/\n/g, "<br>")}</p>`
        : "");
    return `<p></p><p>On ${when}, ${who} wrote:</p><blockquote>${body}</blockquote>`;
  })();

  const replyCtx: ReplyContext = {
    inReplyToMessageId: last._id,
    to: otherParty,
    subject: `Re: ${baseSubject}`,
    fromAddress: myAddress,
    quotedHtml,
  };
  const replyAllCc = (last.cc ?? []).filter((a) => {
    const lc = a.toLowerCase();
    return lc !== myAddress.toLowerCase() && lc !== otherParty.toLowerCase();
  });
  const replyAllCtx: ReplyContext = {
    ...replyCtx,
    cc: replyAllCc.length ? replyAllCc.join(", ") : undefined,
  };
  const forwardCtx: ReplyContext = {
    to: "",
    subject: `Fwd: ${baseSubject}`,
    fromAddress: myAddress,
    quotedHtml,
  };

  async function toggleLabel(labelId: Id<"labels">) {
    const cur = anchor.labelIds ?? [];
    const next = cur.includes(labelId)
      ? cur.filter((id) => id !== labelId)
      : [...cur, labelId];
    await setLabels({ messageId: anchor._id, labelIds: next });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="sm"
          className="gap-1"
          render={
            <Link href="/inbox">
              <ArrowLeft className="size-4" /> Inbox
            </Link>
          }
        />
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            title="Archive"
            onClick={async () => {
              await bulk({ messageIds: threadIds, action: "archive" });
              router.push("/inbox");
            }}
          >
            <Archive className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Trash"
            onClick={async () => {
              await bulk({ messageIds: threadIds, action: "trash" });
              router.push("/inbox");
            }}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      <h1 className="font-semibold text-xl">{thread[0].subject}</h1>

      {labels && labels.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {labels.map((l) => {
            const on = anchorLabels.has(l._id);
            return (
              <button
                key={l._id}
                type="button"
                onClick={() => toggleLabel(l._id)}
                className={`rounded-full px-2 py-0.5 text-xs ${on ? "" : "opacity-40"}`}
                style={{ backgroundColor: `${l.color}22`, color: l.color }}
              >
                {l.name}
              </button>
            );
          })}
        </div>
      )}

      <div className="space-y-3">
        {thread.map((m) => (
          <div key={m._id} className="rounded-lg border p-4">
            <div className="mb-2">
              <div className="flex items-center gap-2">
                <span className="font-medium text-sm">
                  {m.fromName || m.fromEmail}
                </span>
                {m.direction === "inbound" && (
                  <TrustBadge auth={m.authResults} />
                )}
                {m.direction === "outbound" && (
                  <span className="text-muted-foreground text-xs">(you)</span>
                )}
              </div>
              <div className="text-muted-foreground text-xs">
                to {m.toAddress} · {format(m.createdAt, "PPp")}
              </div>
            </div>
            <MessageBody
              html={m.bodyHtml}
              text={m.bodyText}
              defaultBlockRemote={blockRemote}
            />
            {m.attachments.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {m.attachments.map((a) =>
                  a.url ? (
                    <a
                      key={a._id}
                      href={a.url}
                      download={a.filename}
                      className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs hover:bg-accent"
                    >
                      <Download className="size-3" /> {a.filename}
                    </a>
                  ) : null,
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {compose ? (
        <div className="space-y-2 rounded-lg border p-4">
          <MessageComposer replyTo={compose} />
          <Button variant="ghost" size="sm" onClick={() => setCompose(null)}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setCompose(replyCtx)} className="gap-2">
            <Reply className="size-4" /> Reply
          </Button>
          <Button
            variant="outline"
            onClick={() => setCompose(replyAllCtx)}
            className="gap-2"
          >
            <ReplyAll className="size-4" /> Reply all
          </Button>
          <Button
            variant="outline"
            onClick={() => setCompose(forwardCtx)}
            className="gap-2"
          >
            <Forward className="size-4" /> Forward
          </Button>
        </div>
      )}
    </div>
  );
}
