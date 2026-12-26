// Public build-time values only. The browser fixture runs entirely on loopback.
const fixture = !process.env.VERCEL && process.env.IRX_BROWSER_FIXTURE === "1";
function validateOrigin(name, suffix = "") {
  const value = process.env[name];
  const url = new URL(value || "about:blank");
  if (!value || value !== url.origin + suffix || url.protocol !== "https:" ||
      !url.hostname.includes(".") || /(^|\.)localhost$|^[0-9.]+$/.test(url.hostname)) {
    throw new Error(name + " requires an HTTPS origin" + suffix);
  }
}
if (process.env.NODE_ENV === "production" && !fixture) {
  validateOrigin("NEXT_PUBLIC_API_URL", "/api/v1");
  validateOrigin("NEXT_PUBLIC_SITE_URL");
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: { cpus: 1 },
  // Expose env vars ke komponen server untuk metadata generation
  env: {
    NEXT_PUBLIC_SITE_NAME: process.env.NEXT_PUBLIC_SITE_NAME || "IRXPLAY",
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || "https://irxplay.com",
  },
 images: { remotePatterns: [
  { protocol: 'https', hostname: 'api1235.irxplay.com' },
  { protocol: 'https', hostname: 'cdn.irxplay.com' },
]},
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'origin-when-cross-origin' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
