"use client";

import { ImageOff } from "lucide-react";
import { useMemo, useState } from "react";

// Neutralize remote <img> sources so tracking pixels / remote images don't load
// until the reader opts in. The HTML is already sanitized server-side; this is
// the privacy layer on top.
function blockRemote(html: string): { blocked: string; hadRemote: boolean } {
  let hadRemote = false;
  const blocked = html.replace(/<img\b[^>]*>/gi, (tag) =>
    tag.replace(
      /\ssrc\s*=\s*(["'])(https?:\/\/[^"']*)\1/gi,
      (_m, q: string, url: string) => {
        hadRemote = true;
        return ` data-blocked-src=${q}${url}${q}`;
      },
    ),
  );
  return { blocked, hadRemote };
}

export function MessageBody({
  html,
  text,
  defaultBlockRemote,
}: {
  html?: string;
  text?: string;
  defaultBlockRemote: boolean;
}) {
  const [showRemote, setShowRemote] = useState(!defaultBlockRemote);
  const processed = useMemo(
    () => (html ? blockRemote(html) : { blocked: "", hadRemote: false }),
    [html],
  );

  if (!html) {
    return (
      <div className="vemail-prose whitespace-pre-wrap break-words">
        {text ?? ""}
      </div>
    );
  }

  return (
    <div>
      {processed.hadRemote && !showRemote && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-xs">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <ImageOff className="size-3.5" /> Remote images blocked for privacy.
          </span>
          <button
            type="button"
            className="text-primary underline-offset-4 hover:underline"
            onClick={() => setShowRemote(true)}
          >
            Load remote content
          </button>
        </div>
      )}
      <div
        className="vemail-prose break-words"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: inbound HTML is sanitized server-side at ingest (sanitize-html); outbound is the user's own composed content
        dangerouslySetInnerHTML={{
          __html: showRemote ? html : processed.blocked,
        }}
      />
    </div>
  );
}
