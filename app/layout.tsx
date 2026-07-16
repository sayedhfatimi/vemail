import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { serverFeatures } from "@/lib/features";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "vemail",
  description:
    "Your inbox, on your own domain — self-hosted custom-domain email via Resend.",
  applicationName: "vemail",
  appleWebApp: { capable: true, title: "vemail", statusBarStyle: "default" },
  icons: { apple: "/apple-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#3E5F8B",
};

// Rendered per-request so the Convex URL is read from runtime env (not baked at
// build) — lets one image serve any self-hosted backend.
export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Browser-reachable Convex URL (the loopback/LAN/public address the user's
  // browser hits). Distinct from the server-internal CONVEX_URL (backend:3210)
  // that lib/auth-server.ts uses to proxy auth in-network.
  const convexUrl =
    process.env.CONVEX_PUBLIC_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  // Public HTTP-actions origin (port 3211) — used to show the admin their Resend
  // webhook URL. Falls back to the browser Convex URL's :3211 sibling is not
  // attempted; the operator sets CONVEX_SITE_PUBLIC_URL explicitly.
  const webhookOrigin = process.env.CONVEX_SITE_PUBLIC_URL ?? "";
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <Providers convexUrl={convexUrl} webhookOrigin={webhookOrigin}>
          {children}
        </Providers>
        {/* Privacy-friendly analytics (Rybbit / Plausible / Umami) — only when
            both env vars are set. Off by default. */}
        {serverFeatures.analytics && (
          <Script
            src={process.env.ANALYTICS_SCRIPT_URL}
            data-site-id={process.env.ANALYTICS_SITE_ID}
            strategy="afterInteractive"
            defer
          />
        )}
      </body>
    </html>
  );
}
