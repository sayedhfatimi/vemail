"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Loader2 } from "lucide-react";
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
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { api } from "@/convex/_generated/api";
import { authClient } from "@/lib/auth-client";

// Sign-in-only landing. vemail is invite-only: the only place a NEW account can
// be made here is the one-time admin bootstrap, shown when the instance has no
// users yet. Everyone else joins via a tokenized invite link (/invite/<token>).
export function AuthLanding() {
  const { isAuthenticated } = useConvexAuth();
  const router = useRouter();
  const bootstrapNeeded = useQuery(api.instance.bootstrapNeeded);

  const [twoFactor, setTwoFactor] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [useBackup, setUseBackup] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isAuthenticated) router.replace("/inbox");
  }, [isAuthenticated, router]);

  const isBootstrap = bootstrapNeeded === true;

  function resetTwoFactor() {
    setTwoFactor(false);
    setUseBackup(false);
    setCode("");
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (isBootstrap) {
        const res = await authClient.signUp.email({ email, password, name });
        if (res.error) {
          toast.error(res.error.message ?? "Could not create the account");
        } else {
          router.replace("/inbox");
        }
        return;
      }
      const res = await authClient.signIn.email({ email, password });
      if (res.error) {
        toast.error(res.error.message ?? "Sign in failed");
      } else if (res.data && "twoFactorRedirect" in res.data) {
        setTwoFactor(true);
      } else {
        router.replace("/inbox");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(value: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = useBackup
        ? await authClient.twoFactor.verifyBackupCode({ code: value })
        : await authClient.twoFactor.verifyTotp({ code: value });
      if (res.error) {
        toast.error(res.error.message ?? "Invalid code");
        setCode("");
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
        <div>
          <h1 className="font-semibold text-2xl tracking-tight">vemail</h1>
          <p className="text-muted-foreground text-sm">
            Your inbox, on your own domain.
          </p>
        </div>
      </div>

      <Card>
        {twoFactor ? (
          <>
            <CardHeader>
              <CardTitle>Two-factor authentication</CardTitle>
              <CardDescription>
                {useBackup
                  ? "Enter one of your saved backup codes."
                  : "Enter the 6-digit code from your authenticator app."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitCode(code);
                }}
                className="space-y-4"
              >
                {useBackup ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="backup-code">Backup code</Label>
                    <Input
                      id="backup-code"
                      autoComplete="one-time-code"
                      autoFocus
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="flex justify-center">
                    <InputOTP
                      maxLength={6}
                      pattern={REGEXP_ONLY_DIGITS}
                      autoFocus
                      value={code}
                      onChange={setCode}
                      onComplete={submitCode}
                      disabled={busy}
                    >
                      <InputOTPGroup>
                        <InputOTPSlot index={0} />
                        <InputOTPSlot index={1} />
                        <InputOTPSlot index={2} />
                      </InputOTPGroup>
                      <InputOTPSeparator />
                      <InputOTPGroup>
                        <InputOTPSlot index={3} />
                        <InputOTPSlot index={4} />
                        <InputOTPSlot index={5} />
                      </InputOTPGroup>
                    </InputOTP>
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={busy || !code}
                >
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    "Verify"
                  )}
                </Button>
              </form>

              <div className="mt-4 flex flex-col items-center gap-2 text-muted-foreground text-sm">
                <button
                  type="button"
                  className="text-primary underline-offset-4 hover:underline"
                  onClick={() => {
                    setUseBackup((v) => !v);
                    setCode("");
                  }}
                >
                  {useBackup
                    ? "Use your authenticator app instead"
                    : "Use a backup code instead"}
                </button>
                <button
                  type="button"
                  className="underline-offset-4 hover:underline"
                  onClick={resetTwoFactor}
                >
                  Back to sign in
                </button>
              </div>
            </CardContent>
          </>
        ) : (
          <>
            <CardHeader>
              <CardTitle>
                {isBootstrap ? "Create the admin account" : "Welcome back"}
              </CardTitle>
              <CardDescription>
                {isBootstrap
                  ? "This is the first account on this instance — it becomes the administrator."
                  : "Sign in to your inbox."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} className="space-y-4">
                {isBootstrap && (
                  <div className="space-y-1.5">
                    <Label htmlFor="name">Name</Label>
                    <Input
                      id="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete={
                      isBootstrap ? "new-password" : "current-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : isBootstrap ? (
                    "Create admin account"
                  ) : (
                    "Sign in"
                  )}
                </Button>
              </form>

              {!isBootstrap && (
                <p className="mt-4 text-center text-muted-foreground text-sm">
                  vemail is invite-only. Ask your administrator for an invite
                  link.
                </p>
              )}
            </CardContent>
          </>
        )}
      </Card>
    </main>
  );
}
