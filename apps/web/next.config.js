const path = require('path');
const { utils } = require('@ganju/utils');

module.exports = {
  reactStrictMode: true,
  transpilePackages: ['@ganju/ui', '@ganju/utils', '@mui/x-data-grid'],
  outputFileTracingRoot: path.join(__dirname, '../../'),
  outputFileTracingIncludes: {
    '*': ['../../node_modules/@emotion/**']
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_WEB_URL: process.env.NEXT_PUBLIC_WEB_URL,
    NEXT_PUBLIC_MCP_URL: process.env.NEXT_PUBLIC_MCP_URL
  },
  i18n: {
    locales: utils.constants.LANGUAGES,
    defaultLocale: utils.constants.LANGUAGE_EN,
    localeDetection: false
  },
  poweredByHeader: false,
  // No Cross-Origin-Opener-Policy: the WhatsApp signup's Facebook login popup
  // reports back through window.opener.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains'
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value:
              'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()'
          }
        ]
      },
      {
        // The sign-in page is indexable, but only on app.ganju.ai.
        source: '/:path*',
        has: [
          { type: 'host', value: 'development-app\\.vocesqueabrazan\\.com' }
        ],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }]
      }
    ];
  }
};
