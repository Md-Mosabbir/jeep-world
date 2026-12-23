import type { NextConfig } from 'next';

const config: NextConfig = {
  agentRules: false,
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@frameslice/core', '@frameslice/adapter-three'],
};

export default config;
