"use client";

import { useMutation, useQuery } from "convex/react";
import { formatDistanceToNow } from "date-fns";
import { Archive, Loader2, RotateCcw, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { TrustBadge } from "./trust-badge";

export type Folder = "inbox" | "sent" | "starred" | "archived" | "trash";

const TITLES: Record<Folder, string> = {
  inbox: "Inbox",
  sent: "Sent",
  starred: "Starred",
  archived: "Archived",
  trash: "Trash",
};

export function MessageList({ folder }: { folder: Folder }) {
  const messages = useQuery(api.messages.listFolder, { folder });
  const labels = useQuery(api.labels.listMine);
  const toggleStar = useMutation(api.messages.toggleStar);
  const archive = useMutation(api.messages.archive);
  const trash = useMutation(api.messages.trash);
  const restore = useMutation(api.messages.restore);
  const bulk = useMutation(api.messages.bulkAction);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const labelById = new Map((labels ?? []).map((l) => [l._id, l]));

  if (messages === undefined) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  function toggleSel(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function doBulk(action: "archive" | "trash" | "restore" | "read") {
    await bulk({
      messageIds: [...selected] as Id<"messages">[],
      action,
    });
    setSelected(new Set());
  }

  return (
    <div className="space-y-3">
      <div className="flex h-8 items-center justify-between">
        <h1 className="font-semibold text-xl">{TITLES[folder]}</h1>
        {selected.size > 0 && (
          <div className="flex items-center gap-1">
            <span className="mr-1 text-muted-foreground text-sm">
              {selected.size} selected
            </span>
            {folder !== "trash" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => doBulk("archive")}
                title="Archive"
              >
                <Archive className="size-4" />
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => doBulk(folder === "trash" ? "restore" : "trash")}
              title={folder === "trash" ? "Restore" : "Trash"}
            >
              {folder === "trash" ? (
                <RotateCcw className="size-4" />
              ) : (
                <Trash2 className="size-4" />
              )}
            </Button>
            <Button size="sm" variant="outline" onClick={() => doBulk("read")}>
              Mark read
            </Button>
          </div>
        )}
      </div>

      {messages.length === 0 ? (
        <div className="rounded-lg border py-16 text-center text-muted-foreground text-sm">
          Nothing here.
        </div>
      ) : (
        <div className="divide-y rounded-lg border">
          {messages.map((m) => {
            const unread = !m.readAt && m.direction === "inbound";
            const isSel = selected.has(m._id);
            const chips = (m.labelIds ?? [])
              .map((id) => labelById.get(id))
              .filter(Boolean);
            return (
              <div
                key={m._id}
                className={`group flex items-center gap-2 px-3 py-2 hover:bg-accent/40 ${isSel ? "bg-accent/40" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={isSel}
                  onChange={() => toggleSel(m._id)}
                  aria-label="Select"
                />
                <button
                  type="button"
                  title={m.starred ? "Unstar" : "Star"}
                  onClick={() => toggleStar({ messageId: m._id })}
                  className="shrink-0"
                >
                  <Star
                    className={`size-4 ${m.starred ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground"}`}
                  />
                </button>
                <Link
                  href={`/inbox/${m._id}`}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <span
                    className={`w-40 shrink-0 truncate text-sm ${unread ? "font-semibold" : ""}`}
                  >
                    {folder === "sent"
                      ? `To ${m.toAddress}`
                      : m.fromName || m.fromEmail}
                  </span>
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm">
                    {chips.map(
                      (l) =>
                        l && (
                          <span
                            key={l._id}
                            className="shrink-0 rounded px-1.5 py-0.5 text-[10px]"
                            style={{
                              backgroundColor: `${l.color}22`,
                              color: l.color,
                            }}
                          >
                            {l.name}
                          </span>
                        ),
                    )}
                    <span
                      className={`truncate ${unread ? "font-semibold" : ""}`}
                    >
                      {m.subject}
                    </span>
                    {m.snippet && (
                      <span className="truncate text-muted-foreground">
                        — {m.snippet}
                      </span>
                    )}
                  </span>
                  <span className="hidden shrink-0 sm:block">
                    <TrustBadge auth={m.authResults} />
                  </span>
                  <span className="shrink-0 text-muted-foreground text-xs">
                    {formatDistanceToNow(m.createdAt, { addSuffix: true })}
                  </span>
                </Link>
                <div className="hidden shrink-0 items-center gap-1 group-hover:flex">
                  {folder !== "trash" && (
                    <button
                      type="button"
                      title="Archive"
                      onClick={() => archive({ messageId: m._id })}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Archive className="size-4" />
                    </button>
                  )}
                  {folder === "trash" ? (
                    <button
                      type="button"
                      title="Restore"
                      onClick={() => restore({ messageId: m._id })}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="size-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      title="Trash"
                      onClick={() => trash({ messageId: m._id })}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
