import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  outputFileTracingIncludes: { "/sound": ["./sounds/**/*"] },     // read while running, so a host must pack them too
  agentRules: false,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default config;
