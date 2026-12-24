/** @type {import('next').NextConfig} */
const engineUrl = (process.env.ENGINE_INTERNAL_URL || 'http://localhost:8000').replace(/\/$/, '');

const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: '/engine/:path*',
        destination: `${engineUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
