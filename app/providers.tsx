"use client";

import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";
import { ConvexReactClient } from "convex/react";
import { ThemeProvider } from "next-themes";
import { useState } from "react";
import { Toaster } from "sonner";
import { authClient } from "@/lib/auth-client";
import { RuntimeConfigProvider } from "@/lib/runtime-config";

export function Providers({
  children,
  convexUrl,
  webhookOrigin,
}: {
  children: React.ReactNode;
  convexUrl: string;
  webhookOrigin: string;
}) {
  // Created once; URL is provided at runtime by the server layout so a single
  // built image works against any self-hosted Convex backend.
  const [convex] = useState(() => new ConvexReactClient(convexUrl));

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <ConvexBetterAuthProvider client={convex} authClient={authClient}>
        <RuntimeConfigProvider webhookOrigin={webhookOrigin}>
          {children}
        </RuntimeConfigProvider>
        <Toaster richColors closeButton />
      </ConvexBetterAuthProvider>
    </ThemeProvider>
  );
}
