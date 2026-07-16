import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { authComponent, createAuth } from "./auth";

const http = httpRouter();

// Serve the Better Auth endpoints from the Convex HTTP-actions site. The Next.js
// route handler (app/api/auth/[...all]) proxies browser requests here.
authComponent.registerRoutes(http, createAuth);

// Resend webhook: inbound mail (email.received) + delivery events. The Node
// action verifies the svix signature with the decrypted webhook secret and does
// the routing/ingest.
http.route({
  path: "/resend-webhook",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const body = await req.text();
    const result = await ctx.runAction(internal.inbound.handleWebhook, {
      body,
      svixId: req.headers.get("svix-id") ?? "",
      svixTimestamp: req.headers.get("svix-timestamp") ?? "",
      svixSignature: req.headers.get("svix-signature") ?? "",
    });
    return new Response(result.ok ? "ok" : "rejected", {
      status: result.status,
    });
  }),
});

export default http;
