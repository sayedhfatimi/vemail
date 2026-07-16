"use client";

import { useMutation, useQuery } from "convex/react";
import { Copy, Loader2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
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
import { errMessage } from "@/lib/errors-client";

export function InvitesCard() {
  const invites = useQuery(api.invites.list);
  const create = useMutation(api.invites.create);
  const revoke = useMutation(api.invites.revoke);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastLink, setLastLink] = useState<string | null>(null);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { token } = await create({ email });
      const link = `${window.location.origin}/invite/${token}`;
      setLastLink(link);
      setEmail("");
      toast.success("Invite created — share the link below.");
    } catch (err) {
      toast.error(errMessage(err, "Could not create the invite"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invites</CardTitle>
        <CardDescription>
          vemail is invite-only. Create an invite, then share the one-time link.
          The invitee sets their own password and 2FA.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={onCreate} className="flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <label className="font-medium text-sm" htmlFor="invite-email">
              Email to invite
            </label>
            <Input
              id="invite-email"
              type="email"
              placeholder="person@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <Button type="submit" disabled={busy || !email}>
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              "Create invite"
            )}
          </Button>
        </form>

        {lastLink && (
          <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-2">
            <code className="flex-1 truncate text-xs">{lastLink}</code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                navigator.clipboard
                  .writeText(lastLink)
                  .then(() => toast.success("Link copied"))
                  .catch(() => toast.error("Could not copy"))
              }
            >
              <Copy className="size-3.5" /> Copy
            </Button>
          </div>
        )}

        {invites && invites.length > 0 && (
          <div className="space-y-1.5">
            {invites.map((inv) => (
              <div
                key={inv._id}
                className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <span className="truncate">{inv.email}</span>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      inv.status === "accepted"
                        ? "default"
                        : inv.status === "pending"
                          ? "secondary"
                          : "outline"
                    }
                  >
                    {inv.status}
                  </Badge>
                  {inv.status === "pending" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        try {
                          await revoke({ inviteId: inv._id });
                          toast.success("Invite revoked");
                        } catch (err) {
                          toast.error(errMessage(err));
                        }
                      }}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
