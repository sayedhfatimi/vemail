"use client";

import { useAction, useQuery } from "convex/react";
import { CheckCircle2, Copy, Loader2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/convex/_generated/api";
import { errMessage } from "@/lib/errors-client";
import { useWebhookOrigin } from "@/lib/runtime-config";

// Admin: connect the shared Resend account. The API key + webhook secret are
// encrypted server-side (AES-256-GCM) and never returned to the browser.
export function ResendCard() {
  const config = useQuery(api.resendConfig.getConfig);
  const saveConfig = useAction(api.resend.saveConfig);
  const [apiKey, setApiKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const webhookOrigin = useWebhookOrigin();

  const configured = config?.configured === true;
  const webhookUrl = webhookOrigin ? `${webhookOrigin}/resend-webhook` : null;

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await saveConfig({
        apiKey,
        webhookSecret: webhookSecret.trim() || undefined,
      });
      toast.success("Resend connected.");
      setApiKey("");
      setWebhookSecret("");
    } catch (err) {
      toast.error(errMessage(err, "Could not save the Resend credentials"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Resend connection
          {configured && (
            <span className="inline-flex items-center gap-1 text-primary text-sm">
              <CheckCircle2 className="size-4" /> Connected
            </span>
          )}
        </CardTitle>
        <CardDescription>
          {configured ? (
            <>
              Using key{" "}
              <span className="font-mono">{config?.apiKeyMasked}</span>
              {config?.hasWebhookSecret
                ? " · webhook secret set"
                : " · no webhook secret yet"}
              . Enter a new key to replace it.
            </>
          ) : (
            <>
              Paste the API key from your{" "}
              <a
                className="text-primary underline-offset-4 hover:underline"
                href="https://resend.com/api-keys"
                target="_blank"
                rel="noreferrer"
              >
                Resend dashboard
              </a>
              . vemail sends and receives all mail through this one account.
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {webhookUrl ? (
          <div className="space-y-1.5">
            <Label>Your inbound webhook URL</Label>
            <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-2">
              <code className="min-w-0 flex-1 truncate text-xs">
                {webhookUrl}
              </code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  navigator.clipboard
                    .writeText(webhookUrl)
                    .then(() => toast.success("Copied"))
                    .catch(() => toast.error("Could not copy"))
                }
              >
                <Copy className="size-3.5" /> Copy
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              Create a webhook in Resend with this URL, subscribe it to the
              email events, and paste its signing secret below.
            </p>
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">
            Set <span className="font-mono">CONVEX_SITE_PUBLIC_URL</span> in
            your deployment to show your exact inbound webhook URL (
            <span className="font-mono">…/resend-webhook</span>) here.
          </p>
        )}
        <form onSubmit={onSave} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="resend-key">Resend API key</Label>
            <Input
              id="resend-key"
              type="password"
              placeholder="re_..."
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="resend-webhook">
              Webhook signing secret{" "}
              <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="resend-webhook"
              type="password"
              placeholder="whsec_..."
              autoComplete="off"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">
              Verifies inbound mail. Paste the signing secret from the webhook
              you created above. vemail only processes mail for domains you add
              below, so it's safe to share the Resend account.
            </p>
          </div>
          <Button type="submit" disabled={busy || !apiKey}>
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : configured ? (
              "Update credentials"
            ) : (
              "Connect Resend"
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
