const prod = process.env.NODE_ENV === 'production';
// Map tiles, style, sprites and glyphs come from OpenFreeMap; change MAP_HOSTS together with the style URLs if you swap providers.
const mapHosts = process.env.MAP_HOSTS ?? 'https://*.openfreemap.org https://*.openfreemap.com';

// CSP notes: script-src needs 'unsafe-inline' because Next.js inlines its bootstrap data; nothing user-supplied is ever rendered as HTML.
// style-src needs 'unsafe-inline' because MapLibre sets inline styles. MapLibre 6 loads its worker from a real same-origin URL; blob: stays for safety.
// If the map is blank after deploy, set CSP_REPORT_ONLY=1, open the browser console and read the violations.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${mapHosts}`,
  "font-src 'self' data:",
  `connect-src 'self' ${mapHosts}`,
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const security = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=(), payment=()' },
  { key: 'X-Frame-Options', value: 'DENY' },
  ...(prod ? [{ key: process.env.CSP_REPORT_ONLY ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy', value: csp }] : []),
];

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: security },
      // The data files change nightly: cache for an hour, but always revalidate meta.json (the app also checks the build id in every file).
      { source: '/data/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }] },
      { source: '/data/meta.json', headers: [{ key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }] },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }] },
    ];
  },
};
