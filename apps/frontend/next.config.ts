import type { NextConfig } from 'next';

function buildSecurityHeaders(isDev: boolean) {
  const scriptSrc = `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://www.googletagmanager.com`;
  return [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    {
      key: 'Content-Security-Policy',
      value: `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://www.google-analytics.com https://region1.google-analytics.com; frame-ancestors 'none'; base-uri 'self'; object-src 'none'`,
    },
  ];
}

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  // `pnpm e2e` builds into its own directory so it never touches a running development server. Unset elsewhere.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  transpilePackages: ['@dk/shared'],
  images: { formats: ['image/avif', 'image/webp'] },
  async headers() {
    const isDev = process.env.NODE_ENV === 'development';
    return [{ source: '/:path*', headers: buildSecurityHeaders(isDev) }];
  },
  /**
   * Local development: proxy /api/v1 to the Express API so the browser stays same-origin (the admin
   * session cookie is SameSite=Strict). In production Nginx routes /api before requests reach Next.
   */
  async rewrites() {
    const target = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000/api/v1';
    return [{ source: '/api/v1/:path*', destination: `${target}/:path*` }];
  },
  async redirects() {
    return [
      { source: '/products', destination: '/loans', permanent: true },
      { source: '/cibil-score', destination: '/credit-score', permanent: true },
      { source: '/calculators', destination: '/calculators/emi', permanent: false },
    ];
  },
};

export default config;
