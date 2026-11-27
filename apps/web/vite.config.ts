import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'

// Content-Security-Policy, in report-only mode first: browsers send what it
// would block to /api/csp-report (logged by the server) without breaking
// anything. Once the logs are quiet, rename the header to
// Content-Security-Policy to enforce it. Inline scripts stay allowed because
// server rendering inlines the hydration data.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:", // Google profile photos, legacy HRMS uploads
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self' blob:", // PDF previews
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "frame-ancestors 'self'",
  'report-uri /api/csp-report',
].join('; ')

// Sent with every response: pages, API and files.
const SECURITY_HEADERS = {
  // Other websites can't frame the admin (clickjacking).
  'x-frame-options': 'SAMEORIGIN',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  // HTTPS only from now on (ignored by browsers over plain HTTP, e.g. in development).
  'strict-transport-security': 'max-age=31536000',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'content-security-policy-report-only': CSP,
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  server: {
    warmup: { clientFiles: ['./src/routes/admin/**/*.tsx', './src/components/**/*.tsx'] },
  },
  plugins: [
    nitro({
      // Ship .gz and .br copies of the JS/CSS so the server never compresses on the fly.
      compressPublicAssets: { gzip: true, brotli: true },
      routeRules: {
        '/**': { headers: SECURITY_HEADERS },
        // Hashed file names change with every build, so browsers keep them for a year.
        '/assets/**': { headers: { ...SECURITY_HEADERS, 'cache-control': 'public, max-age=31536000, immutable' } },
      },
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})
