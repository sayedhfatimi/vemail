"use client";

import { useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { RichEditor } from "@/components/compose/rich-editor";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { errMessage } from "@/lib/errors-client";

function SignatureRow({
  address,
  signature,
}: {
  address: Doc<"addresses">;
  signature: Doc<"signatures"> | undefined;
}) {
  const upsert = useMutation(api.signatures.upsert);
  const [html, setHtml] = useState(signature?.html ?? "");
  const [isDefault, setIsDefault] = useState(signature?.isDefault ?? false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await upsert({ addressId: address._id, html, isDefault });
      toast.success("Signature saved");
    } catch (err) {
      toast.error(errMessage(err, "Could not save the signature"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="font-medium text-sm">
        {address.prefix}@{address.domain}
      </div>
      <RichEditor
        initialContent={signature?.html ?? ""}
        onChange={setHtml}
        placeholder="Your signature…"
        minHeight="min-h-[5rem]"
      />
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Switch
            id={`default-${address._id}`}
            checked={isDefault}
            onCheckedChange={setIsDefault}
          />
          <Label htmlFor={`default-${address._id}`} className="font-normal">
            Default signature
          </Label>
        </div>
        <Button type="button" size="sm" onClick={save} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : "Save"}
        </Button>
      </div>
    </div>
  );
}

export function SignaturesCard() {
  const addresses = useQuery(api.addresses.listMine);
  const signatures = useQuery(api.signatures.listMine);

  const loading = addresses === undefined || signatures === undefined;
  const byAddress = new Map((signatures ?? []).map((s) => [s.addressId, s]));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Signatures</CardTitle>
        <CardDescription>
          A signature per address, appended when you compose from it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : addresses.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Claim an address in the{" "}
            <span className="font-medium">Addresses</span> tab first — then you
            can set a signature for it here.
          </p>
        ) : (
          addresses.map((a) => (
            <SignatureRow
              key={a._id}
              address={a}
              signature={byAddress.get(a._id)}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}
