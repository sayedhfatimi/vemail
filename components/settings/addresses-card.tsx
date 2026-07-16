"use client";

import { useMutation, useQuery } from "convex/react";
import { Loader2, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SelectField } from "@/components/select-field";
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
import { errMessage } from "@/lib/errors-client";

// Any user: claim prefix@domain addresses on verified domains. Mail to any of
// them lands in this user's inbox; they can also send from any of them.
export function AddressesCard() {
  const addresses = useQuery(api.addresses.listMine);
  const domains = useQuery(api.resendConfig.verifiedDomains);
  const claim = useMutation(api.addresses.claim);
  const remove = useMutation(api.addresses.remove);
  const [prefix, setPrefix] = useState("");
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);

  const verified = domains ?? [];
  const selectedDomain = domain || verified[0] || "";

  async function onClaim(e: FormEvent) {
    e.preventDefault();
    if (!selectedDomain) return;
    setBusy(true);
    try {
      await claim({ prefix, domain: selectedDomain });
      toast.success(`Claimed ${prefix.toLowerCase()}@${selectedDomain}`);
      setPrefix("");
    } catch (err) {
      toast.error(errMessage(err, "Could not claim that address"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your addresses</CardTitle>
        <CardDescription>
          Claim addresses on your verified domains. Mail to any of them lands in
          your inbox, and you can send from any of them.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {verified.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No verified domains yet. A domain needs to be added and verified
            (Administration → Domains) before you can claim an address.
          </p>
        ) : (
          <form onSubmit={onClaim} className="flex items-end gap-2">
            <div className="flex-1 space-y-1.5">
              <label className="font-medium text-sm" htmlFor="prefix">
                Prefix
              </label>
              <Input
                id="prefix"
                placeholder="you"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                required
              />
            </div>
            <span className="pb-2 text-muted-foreground">@</span>
            <div className="space-y-1.5">
              <label className="font-medium text-sm" htmlFor="domain">
                Domain
              </label>
              <SelectField
                id="domain"
                value={selectedDomain}
                onValueChange={setDomain}
                options={verified.map((d) => ({ value: d, label: d }))}
                className="w-[11rem]"
              />
            </div>
            <Button type="submit" disabled={busy || !prefix}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : "Claim"}
            </Button>
          </form>
        )}

        {addresses && addresses.length > 0 && (
          <ul className="space-y-1.5">
            {addresses.map((a) => (
              <li
                key={a._id}
                className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
              >
                <span className="font-medium">
                  {a.prefix}@{a.domain}
                </span>
                <ConfirmDialog
                  title={`Remove ${a.prefix}@${a.domain}?`}
                  description="You'll stop receiving mail at this address."
                  confirmLabel="Remove"
                  destructive
                  onConfirm={async () => {
                    try {
                      await remove({ addressId: a._id });
                      toast.success("Address removed");
                    } catch (err) {
                      toast.error(errMessage(err));
                    }
                  }}
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Remove address"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
