import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['firebase-admin'],
  // Logo da marca até 1 MB + folga do multipart.
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  // v2: Métricas virou Resultados (com custo por resultado).
  redirects: async () => [{ source: '/metricas', destination: '/resultados', permanent: true }],
};

export default nextConfig;
