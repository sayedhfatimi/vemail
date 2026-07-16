# vemail — Agent Guide

vemail is a **self-hosted, FOSS custom-domain email client** — a Gmail/Proton-class inbox
that sends and receives on your own domain via **Resend**, with none of the big-name
providers. Next.js 16 (App Router) + **self-hosted Convex** + Better Auth + shadcn/ui (Base UI
variant) + TipTap. It ships as one prebuilt `linux/amd64` GHCR image plus a self-hosted Convex
backend, driven by a single `docker-compose.yml`.

## Product model

- **Multi-user, private inboxes.** The first registered user becomes **admin**; everyone else
  is a regular user. Each user owns their own `prefix@domain` addresses and sees only their own
  inbox.
- **Invite-only.** There is **no public sign-up page**. Account creation happens in exactly two
  guarded places: a one-time **first-run admin bootstrap** (shown only when 0 users exist) and
  **tokenized invite-accept** pages. Never add an open registration endpoint.
- **One shared Resend account per instance**, configured **in the dashboard** by the admin (not
  env). The API key + webhook secret are **AES-256-GCM encrypted at rest** in Convex under the
  operator-set `VEMAIL_ENCRYPTION_KEY`; they are never returned raw to the client.

## Resend is a hard dependency — public HTTPS required

vemail requires internet egress and a **public HTTPS endpoint** (external
TLS-terminating proxy) so Resend can deliver inbound mail to the webhook. Email is the core
capability, not a gated integration. `lib/features.ts` still gates genuinely-optional bits
(e.g. analytics); "is email configured?" is a Convex query on `resendConfig`, not an env flag.

## Email engine rules

- **Do NOT use the `@convex-dev/resend` component** — it reads its key from env, and we hold the
  key encrypted in the DB. Use **direct Resend REST** for sending + the Receiving API for inbound,
  inside `"use node"` actions that decrypt the key at call time (`convex/lib/crypto.ts`).
- **Inbound** arrives at one webhook (`/resend-webhook`): verify the svix signature with the
  decrypted webhook secret, route `email.received` to the owning user by looking up the recipient
  in `addresses`, fetch the full email + attachment bytes, store attachments in Convex file
  storage, parse SPF/DKIM/DMARC into `authResults`, and insert under the owner. Unmatched → the
  `unmatchedInbound` dead-letter. Delivery events → `emailRecords`.
- **Always sanitize** inbound HTML (`sanitize-html`) before storing, and strip quoted history on
  replies (`email-reply-parser`). Block remote images by default at render time.
- **Undo-send** is a Convex-scheduler delay: enqueue `pendingSends` + schedule the real send at
  `now + undoSendSeconds`; cancel cancels the scheduled function.

## Package manager

Use **bun** exclusively (never npm/yarn/pnpm). `bun install`, `bun add <pkg>`, `bun run <script>`.
Commit `bun.lock`.

## Quality checks — all four must be green before a release

| Command | What it does |
| --- | --- |
| `bun run dev` | Next.js dev server |
| `bun run build` | Production build |
| `bun run lint` | `biome check` |
| `tsc --noEmit` | Type check |
| `bun run test` | `vitest run` (incl. `convex-test` for Convex functions) |

## Convex conventions

- Schema in `convex/schema.ts` via `defineSchema`/`defineTable`; index common query paths.
  Use the literal-union validators in `convex/lib/constants.ts` for enum-like fields.
- Every query/mutation is **ownership-gated** via the builders in `convex/lib/functions.ts`
  (`authedQuery`/`authedMutation` + `convex/lib/owner.ts`), which inject `ctx.userId`. Admin-only
  functions additionally check `profiles.role === "admin"`. Never trust an implicit filter alone.
- User-facing failures: `throw new ConvexError({ code, message })` via `appError`. Programmer
  errors: `throw new Error(...)`.

### Generated code is NEVER hand-maintained

`convex/_generated/*` is machine-generated and **must never be hand-edited or hand-written**.
Codegen needs a **running backend** (it fails offline — there is no always-on dev deployment).
After any change to `convex/schema.ts` or a Convex function signature:

1. Start only the self-hosted Convex backend: `docker compose up -d convex`
   Wait until healthy: `curl -f http://127.0.0.1:3210/version`.
2. Push functions + regenerate types: `bunx convex dev --once`
   (reads `CONVEX_SELF_HOSTED_URL` + `CONVEX_SELF_HOSTED_ADMIN_KEY` from `.env.local`).
3. Commit the regenerated `convex/_generated/*` alongside the change.

If `bunx convex dev --once` fails with `BadAdminKey`, mint a matching key from the running
container and use it just for the codegen run — do NOT hand-edit the generated files:

```
KEY=$(docker compose exec -T convex ./generate_admin_key.sh | tail -1)
CONVEX_SELF_HOSTED_URL=http://127.0.0.1:3210 \
  CONVEX_SELF_HOSTED_ADMIN_KEY="$KEY" bunx convex dev --once
```

`convex/_generated` is committed and Biome-ignored.

## Secrets & encryption

- `scripts/setup.sh` generates the required secrets once: `BETTER_AUTH_SECRET`,
  `CONVEX_INSTANCE_SECRET` (pins the backend so the admin key stays stable across deploys),
  the minted `CONVEX_SELF_HOSTED_ADMIN_KEY`, and **`VEMAIL_ENCRYPTION_KEY`** (32-byte AES key,
  hex). `docker-entrypoint.sh` pushes `VEMAIL_ENCRYPTION_KEY` to the Convex backend env on boot.
- Resend credentials are entered in the dashboard, encrypted with that key, and stored in
  `resendConfig`. Deploy onto a FRESH `vemail-convex-data` volume so the pinned secret matches.

## Components

- shadcn/ui Base UI variant (`components.json` → `style: "base-nova"`, `@base-ui/react`, lucide
  icons). UI primitives in `components/ui/`; domain components in `components/<feature>/`; layout
  in `components/layout/`. Route-scoped components under `app/.../_components/`.
- The rich-text composer is a deliberately small, email-safe TipTap subset.

## Commits & releases

- Conventional commits: `feat|fix|chore|refactor|docs|test|perf|ci(scope): subject`.
- **A version bump + tag goes in its OWN commit**, never bundled with implementation. Land the
  implementation commit(s) first; then bump `package.json` (runtime reads the version from it),
  commit as `chore(release): vX.Y.Z`, and `git tag vX.Y.Z`.
- Tagged `v*` builds publish a `linux/amd64` GHCR image; CI enforces `tag == package.json`
  version. Push commits touching `.github/workflows/**` over **SSH** (the gh HTTPS token lacks the
  `workflow` scope).
- vemail follows semver from `0.1.0`; stay in `0.x` until the first feature-complete release.
