"use client";

import { useMutation, useQuery } from "convex/react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { api } from "@/convex/_generated/api";
import { errMessage } from "@/lib/errors-client";

// Admin: see every address across all users, and revoke any of them.
export function AddressOversightCard() {
  const addresses = useQuery(api.addresses.listAll);
  const revoke = useMutation(api.addresses.revokeAny);

  return (
    <Card>
      <CardHeader>
        <CardTitle>All addresses</CardTitle>
        <CardDescription>
          Every claimed address on this instance. Revoke any that shouldn't
          exist.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!addresses || addresses.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No addresses claimed yet.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {addresses.map((a) => (
              <li
                key={a._id}
                className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate">
                  <span className="font-medium">
                    {a.prefix}@{a.domain}
                  </span>
                  <span className="text-muted-foreground">
                    {" · "}
                    {a.ownerName ?? "unknown owner"}
                  </span>
                </span>
                <ConfirmDialog
                  title={`Revoke ${a.prefix}@${a.domain}?`}
                  description="This removes the address from its owner."
                  confirmLabel="Revoke"
                  destructive
                  onConfirm={async () => {
                    try {
                      await revoke({ addressId: a._id });
                      toast.success("Address revoked");
                    } catch (err) {
                      toast.error(errMessage(err));
                    }
                  }}
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Revoke address"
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
