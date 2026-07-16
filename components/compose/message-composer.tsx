"use client";

import { useMutation, useQuery } from "convex/react";
import { Loader2, Paperclip, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SelectField } from "@/components/select-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errMessage } from "@/lib/errors-client";
import { RichEditor } from "./rich-editor";

type Attachment = {
  storageId: Id<"_storage">;
  filename: string;
  contentType: string;
};

export type ReplyContext = {
  inReplyToMessageId?: Id<"messages">;
  to: string;
  cc?: string;
  subject: string;
  fromAddress?: string;
  quotedHtml?: string;
};

function parseRecipients(s: string): string[] {
  return s
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter((x) => x.includes("@"));
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, "").trim();
}

export function MessageComposer({ replyTo }: { replyTo?: ReplyContext }) {
  const router = useRouter();
  const addresses = useQuery(api.addresses.listMine);
  const signatures = useQuery(api.signatures.listMine);
  const enqueueSend = useMutation(api.messages.enqueueSend);
  const cancelSend = useMutation(api.messages.cancelSend);
  const saveDraft = useMutation(api.drafts.save);
  const removeDraft = useMutation(api.drafts.remove);
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);

  const [from, setFrom] = useState("");
  const [to, setTo] = useState(replyTo?.to ?? "");
  const [cc, setCc] = useState(replyTo?.cc ?? "");
  const [bcc, setBcc] = useState("");
  const [showCcBcc, setShowCcBcc] = useState(Boolean(replyTo?.cc));
  const [subject, setSubject] = useState(replyTo?.subject ?? "");
  const [bodyHtml, setBodyHtml] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const draftIdRef = useRef<Id<"drafts"> | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);

  const ready = addresses !== undefined && signatures !== undefined;

  // Default the from-address once addresses load (prefer the replied-to address).
  useEffect(() => {
    if (!addresses || addresses.length === 0 || from) return;
    const owned = addresses.map((a) => `${a.prefix}@${a.domain}`);
    setFrom(
      replyTo?.fromAddress && owned.includes(replyTo.fromAddress)
        ? replyTo.fromAddress
        : owned[0],
    );
  }, [addresses, from, replyTo]);

  // Initial editor content: an empty line to type on, the default signature,
  // then any quoted original (reply/forward).
  const initialBody = (() => {
    const def =
      signatures && signatures.length > 0
        ? (signatures.find((s) => s.isDefault) ?? signatures[0])
        : null;
    const sig = def ? `<p></p><p>--</p>${def.html}` : "<p></p>";
    return `${sig}${replyTo?.quotedHtml ?? ""}`;
  })();

  // Debounced draft autosave.
  useEffect(() => {
    const hasContent =
      subject.trim() ||
      to.trim() ||
      stripHtml(bodyHtml) ||
      attachments.length > 0;
    if (!hasContent) return;
    const t = setTimeout(() => {
      saveDraft({
        draftId: draftIdRef.current,
        to: parseRecipients(to),
        cc: parseRecipients(cc),
        bcc: parseRecipients(bcc),
        subject,
        bodyHtml,
        attachments,
        inReplyToMessageId: replyTo?.inReplyToMessageId,
      })
        .then((id) => {
          draftIdRef.current = id;
        })
        .catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [subject, to, cc, bcc, bodyHtml, attachments, saveDraft, replyTo]);

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const url = await generateUploadUrl({});
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        const json = (await res.json()) as { storageId: string };
        setAttachments((prev) => [
          ...prev,
          {
            storageId: json.storageId as Id<"_storage">,
            filename: file.name,
            contentType: file.type || "application/octet-stream",
          },
        ]);
      }
    } catch (err) {
      toast.error(errMessage(err, "Upload failed"));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onSend() {
    const toList = parseRecipients(to);
    if (!toList.length) {
      toast.error("Add at least one recipient.");
      return;
    }
    if (!from) {
      toast.error("Choose an address to send from.");
      return;
    }
    setSending(true);
    try {
      const ccList = parseRecipients(cc);
      const bccList = parseRecipients(bcc);
      const { pendingSendId, undoSeconds } = await enqueueSend({
        from,
        to: toList,
        cc: ccList.length ? ccList : undefined,
        bcc: bccList.length ? bccList : undefined,
        subject: subject.trim() || "(no subject)",
        bodyHtml,
        attachments: attachments.length ? attachments : undefined,
        inReplyToMessageId: replyTo?.inReplyToMessageId,
      });
      if (draftIdRef.current) {
        await removeDraft({ draftId: draftIdRef.current }).catch(() => {});
      }
      toast("Sending…", {
        duration: Math.max(1, undoSeconds) * 1000,
        action:
          undoSeconds > 0
            ? {
                label: "Undo",
                onClick: () => {
                  cancelSend({ pendingSendId })
                    .then(() => toast.info("Send undone"))
                    .catch(() => {});
                },
              }
            : undefined,
      });
      router.push("/inbox");
    } catch (err) {
      toast.error(errMessage(err, "Could not send"));
      setSending(false);
    }
  }

  if (!ready) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (addresses.length === 0) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center text-muted-foreground text-sm">
        You need an address before you can send. Claim one in Settings → Your
        addresses.
      </div>
    );
  }

  const owned = addresses.map((a) => `${a.prefix}@${a.domain}`);

  return (
    <div className="space-y-3">
      <h1 className="font-semibold text-xl">
        {replyTo ? "Reply" : "New message"}
      </h1>

      <div className="flex items-center gap-2">
        <span className="w-14 text-muted-foreground text-sm">From</span>
        <SelectField
          value={from}
          onValueChange={setFrom}
          options={owned.map((a) => ({ value: a, label: a }))}
          className="flex-1"
        />
      </div>

      <div className="flex items-center gap-2">
        <span className="w-14 text-muted-foreground text-sm">To</span>
        <Input
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="recipient@example.com"
          className="flex-1"
        />
        {!showCcBcc && (
          <button
            type="button"
            className="text-muted-foreground text-xs hover:text-foreground"
            onClick={() => setShowCcBcc(true)}
          >
            Cc/Bcc
          </button>
        )}
      </div>

      {showCcBcc && (
        <>
          <div className="flex items-center gap-2">
            <span className="w-14 text-muted-foreground text-sm">Cc</span>
            <Input
              value={cc}
              onChange={(e) => setCc(e.target.value)}
              className="flex-1"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-14 text-muted-foreground text-sm">Bcc</span>
            <Input
              value={bcc}
              onChange={(e) => setBcc(e.target.value)}
              className="flex-1"
            />
          </div>
        </>
      )}

      <div className="flex items-center gap-2">
        <span className="w-14 text-muted-foreground text-sm">Subject</span>
        <Input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="flex-1"
        />
      </div>

      <RichEditor initialContent={initialBody} onChange={setBodyHtml} />

      {attachments.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {attachments.map((a, i) => (
            <li
              key={a.storageId}
              className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
            >
              <Paperclip className="size-3" />
              <span className="max-w-[12rem] truncate">{a.filename}</span>
              <button
                type="button"
                onClick={() =>
                  setAttachments((prev) => prev.filter((_, j) => j !== i))
                }
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between">
        <Button onClick={onSend} disabled={sending}>
          {sending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Send className="size-4" />
          )}
          Send
        </Button>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => onFiles(e.target.files)}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="Attach files"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Paperclip className="size-4" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
