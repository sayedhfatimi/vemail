import { ShieldAlert, ShieldCheck } from "lucide-react";

type Auth = { spf: string; dkim: string; dmarc: string };

// Proton-style sender-auth signal from the SPF/DKIM/DMARC results we parsed on
// receipt. Green when the sender authenticated, red when it failed, nothing when
// there's no signal.
export function TrustBadge({ auth }: { auth?: Auth | null }) {
  if (!auth) return null;
  const failed =
    auth.spf === "fail" || auth.dkim === "fail" || auth.dmarc === "fail";
  const verified =
    auth.dmarc === "pass" || (auth.spf === "pass" && auth.dkim === "pass");

  if (failed) {
    return (
      <span
        className="inline-flex items-center gap-1 text-destructive text-xs"
        title={`SPF ${auth.spf} · DKIM ${auth.dkim} · DMARC ${auth.dmarc}`}
      >
        <ShieldAlert className="size-3.5" /> Failed authentication
      </span>
    );
  }
  if (verified) {
    return (
      <span
        className="inline-flex items-center gap-1 text-primary text-xs"
        title={`SPF ${auth.spf} · DKIM ${auth.dkim} · DMARC ${auth.dmarc}`}
      >
        <ShieldCheck className="size-3.5" /> Verified sender
      </span>
    );
  }
  return null;
}
