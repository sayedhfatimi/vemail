"use client";

import { useQuery } from "convex/react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";

// Watches the (reactive) inbox and toasts when a new message arrives. The first
// snapshot seeds the "seen" set without notifying.
export function NewMailNotifier() {
  const messages = useQuery(api.messages.listFolder, { folder: "inbox" });
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!messages) return;
    if (seen.current === null) {
      seen.current = new Set(messages.map((m) => m._id));
      return;
    }
    for (const m of messages) {
      if (!seen.current.has(m._id)) {
        seen.current.add(m._id);
        toast(`New mail from ${m.fromName || m.fromEmail}`, {
          description: m.subject,
        });
      }
    }
  }, [messages]);

  return null;
}
