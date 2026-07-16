"use client";

import { createContext, useContext } from "react";

// Runtime (per-request) config injected by the server layout so one built image
// works against any deployment. Currently just the public HTTP-actions origin
// used to show the admin their Resend webhook URL.
type RuntimeConfig = { webhookOrigin: string };

const RuntimeConfigContext = createContext<RuntimeConfig>({
  webhookOrigin: "",
});

export function RuntimeConfigProvider({
  webhookOrigin,
  children,
}: {
  webhookOrigin: string;
  children: React.ReactNode;
}) {
  return (
    <RuntimeConfigContext.Provider value={{ webhookOrigin }}>
      {children}
    </RuntimeConfigContext.Provider>
  );
}

// The public Convex HTTP-actions origin (port 3211). The Resend webhook URL is
// `${webhookOrigin}/resend-webhook`. Empty when the operator hasn't set it.
export function useWebhookOrigin(): string {
  return useContext(RuntimeConfigContext).webhookOrigin;
}
