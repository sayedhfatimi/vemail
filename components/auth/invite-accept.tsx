"use client";

import { useMutation } from "convex/react";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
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
import { authClient } from "@/lib/auth-client";

type State =
  | { kind: "checking" }
  | { kind: "invalid" }
  | { kind: "valid"; email: string | null };

// Tokenized invite acceptance: validate the token, then let the invitee set a
// name + password. Account creation is allowed by the auth create hook because a
// matching pending invite exists for this email.
export function InviteAccept({ token }: { token: string }) {
  const router = useRouter();
  const redeem = useMutation(api.invites.redeem);
  const [state, setState] = useState<State>({ kind: "checking" });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    redeem({ token })
      .then((res) => {
        if (!active) return;
        if (res.valid) {
          setState({ kind: "valid", email: res.email });
          if (res.email) setEmail(res.email);
        } else {
          setState({ kind: "invalid" });
        }
      })
      .catch(() => active && setState({ kind: "invalid" }));
    return () => {
      active = false;
    };
  }, [redeem, token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await authClient.signUp.email({ email, password, name });
      if (res.error) {
        toast.error(res.error.message ?? "Could not create the account");
      } else {
        router.replace("/inbox");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        {/** biome-ignore lint/performance/noImgElement: static local SVG mark */}
        <img src="/logo.svg" alt="vemail" width={56} height={56} />
        <h1 className="font-semibold text-2xl tracking-tight">vemail</h1>
      </div>

      <Card>
        {state.kind === "checking" && (
          <CardContent className="flex items-center justify-center py-10">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </CardContent>
        )}

        {state.kind === "invalid" && (
          <>
            <CardHeader>
              <CardTitle>Invite not valid</CardTitle>
              <CardDescription>
                This invite link is invalid, already used, or expired. Ask your
                administrator for a new one.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="outline"
                className="w-full"
                render={<Link href="/">Back to sign in</Link>}
              />
            </CardContent>
          </>
        )}

        {state.kind === "valid" && (
          <>
            <CardHeader>
              <CardTitle>Accept your invite</CardTitle>
              <CardDescription>
                Set your name and a password to create your vemail account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    readOnly={state.email !== null}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    "Create account"
                  )}
                </Button>
              </form>
            </CardContent>
          </>
        )}
      </Card>
    </main>
  );
}
