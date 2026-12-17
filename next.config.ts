import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  // Next 16.5's `next dev` writes agent instructions into AGENTS.md; this repo
  // keeps none, so don't create one.
  agentRules: false,
  experimental: {
    // Next 16.5's `next dev` writes upgrade reminders for coding agents into AGENTS.md
    // and checks the npm registry for them; framework upgrades stay the owner's call.
    agentUpgrade: false,
    globalNotFound: true,
  },
};

export default nextConfig;
