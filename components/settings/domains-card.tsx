"use client";

import { useAction, useQuery } from "convex/react";
import { Copy, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { errMessage } from "@/lib/errors-client";

function StatusBadge({ status }: { status: string }) {
  const variant =
    status === "verified"
      ? "default"
      : status === "failed"
        ? "destructive"
        : "secondary";
  return <Badge variant={variant}>{status}</Badge>;
}

function copy(value: string) {
  navigator.clipboard
    .writeText(value)
    .then(() => toast.success("Copied"))
    .catch(() => toast.error("Could not copy"));
}

function DomainRow({ domain }: { domain: Doc<"domains"> }) {
  const refresh = useAction(api.resend.refreshDomain);
  const remove = useAction(api.resend.removeDomain);
  const [busy, setBusy] = useState(false);

  async function onRefresh() {
    setBusy(true);
    try {
      await refresh({ domainId: domain._id });
    } catch (err) {
      toast.error(errMessage(err, "Could not refresh the domain"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-medium">{domain.domain}</span>
          <StatusBadge status={domain.status} />
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onRefresh}
            disabled={busy}
            title="Verify / refresh"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
          </Button>
          <ConfirmDialog
            title={`Remove ${domain.domain}?`}
            description="This removes the domain from Resend and vemail. Addresses under it will stop receiving mail."
            confirmLabel="Remove"
            destructive
            onConfirm={async () => {
              try {
                await remove({ domainId: domain._id });
                toast.success("Domain removed");
              } catch (err) {
                toast.error(errMessage(err));
              }
            }}
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Remove domain"
              >
                <Trash2 className="size-4" />
              </Button>
            }
          />
        </div>
      </div>

      {domain.status !== "verified" && domain.dnsRecords.length > 0 && (
        <div className="mt-3 space-y-2">
          <p className="text-muted-foreground text-xs">
            Add these DNS records at your domain provider, then press verify:
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="pr-3 font-medium">Type</th>
                  <th className="pr-3 font-medium">Name</th>
                  <th className="pr-3 font-medium">Value</th>
                  <th className="pr-3 font-medium">Prio</th>
                  <th />
                </tr>
              </thead>
              <tbody className="font-mono">
                {domain.dnsRecords.map((r) => (
                  <tr
                    key={`${r.type}-${r.name}-${r.value}`}
                    className="border-t"
                  >
                    <td className="py-1 pr-3">{r.type}</td>
                    <td
                      className="max-w-[10rem] truncate py-1 pr-3"
                      title={r.name}
                    >
                      {r.name}
                    </td>
                    <td
                      className="max-w-[16rem] truncate py-1 pr-3"
                      title={r.value}
                    >
                      {r.value}
                    </td>
                    <td className="py-1 pr-3">{r.priority ?? ""}</td>
                    <td className="py-1">
                      <button
                        type="button"
                        onClick={() => copy(r.value)}
                        title="Copy value"
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <Copy className="size-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// Admin: add domains to the shared Resend account and walk the DNS setup.
export function DomainsCard() {
  const domains = useQuery(api.resendConfig.listDomains);
  const addDomain = useAction(api.resend.addDomain);
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await addDomain({ domain });
      toast.success("Domain added — add the DNS records below.");
      setDomain("");
    } catch (err) {
      toast.error(errMessage(err, "Could not add the domain"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Domains</CardTitle>
        <CardDescription>
          Add a domain, then add the DNS records it shows (MX + SPF/DKIM/DMARC)
          at your domain provider. Verification usually completes within
          minutes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={onAdd} className="flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <label className="font-medium text-sm" htmlFor="new-domain">
              Domain
            </label>
            <Input
              id="new-domain"
              placeholder="example.com"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              required
            />
          </div>
          <Button type="submit" disabled={busy || !domain}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : "Add domain"}
          </Button>
        </form>

        {domains === undefined ? (
          <p className="text-muted-foreground text-sm">Loading…</p>
        ) : domains.length === 0 ? (
          <p className="text-muted-foreground text-sm">No domains yet.</p>
        ) : (
          <div className="space-y-3">
            {domains.map((d) => (
              <DomainRow key={d._id} domain={d} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
