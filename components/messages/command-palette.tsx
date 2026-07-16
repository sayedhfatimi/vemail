"use client";

import { Command } from "cmdk";
import { useQuery } from "convex/react";
import { formatDistanceToNow } from "date-fns";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/convex/_generated/api";
import type { Folder } from "./message-list";

const FOLDER_BY_PATH: Record<string, Folder> = {
  "/inbox": "inbox",
  "/inbox/starred": "starred",
  "/inbox/sent": "sent",
  "/inbox/archived": "archived",
  "/inbox/trash": "trash",
};

const FOLDER_LABEL: Record<Folder, string> = {
  inbox: "Inbox",
  starred: "Starred",
  sent: "Sent",
  archived: "Archived",
  trash: "Trash",
};

// A cmdk palette that pops up (⌘K or /) and filters the CURRENT folder's mail.
export function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname() ?? "/inbox";
  const [open, setOpen] = useState(false);

  const folder: Folder = FOLDER_BY_PATH[pathname] ?? "inbox";
  const messages = useQuery(
    api.messages.listFolder,
    open ? { folder } : "skip",
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      const typing =
        !!el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.isContentEditable);
      if (
        (e.key === "k" && (e.metaKey || e.ctrlKey)) ||
        (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey)
      ) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    }
    const openHandler = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("vemail:open-search", openHandler);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("vemail:open-search", openHandler);
    };
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="overflow-hidden p-0 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">
          Filter {FOLDER_LABEL[folder]}
        </DialogTitle>
        <Command
          label={`Filter ${FOLDER_LABEL[folder]}`}
          className="flex flex-col"
        >
          <Command.Input
            autoFocus
            placeholder={`Filter ${FOLDER_LABEL[folder]}…`}
            className="w-full border-b bg-transparent px-4 py-3 text-sm outline-none placeholder:text-muted-foreground"
          />
          <Command.List className="max-h-[60vh] overflow-y-auto p-1">
            <Command.Empty className="py-8 text-center text-muted-foreground text-sm">
              {messages === undefined ? "Loading…" : "No matches."}
            </Command.Empty>
            {(messages ?? []).map((m) => (
              <Command.Item
                key={m._id}
                value={`${m.subject} ${m.fromEmail} ${m.fromName ?? ""} ${m.snippet ?? ""} ${m._id}`}
                onSelect={() => {
                  setOpen(false);
                  router.push(`/inbox/${m._id}`);
                }}
                className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm data-[selected=true]:bg-accent"
              >
                <span className="w-40 shrink-0 truncate">
                  {folder === "sent"
                    ? `To ${m.toAddress}`
                    : m.fromName || m.fromEmail}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {m.subject}
                  {m.snippet && (
                    <span className="text-muted-foreground">
                      {" "}
                      — {m.snippet}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-muted-foreground text-xs">
                  {formatDistanceToNow(m.createdAt, { addSuffix: true })}
                </span>
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
