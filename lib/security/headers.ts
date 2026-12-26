/** Headers that are identical for every response. The CSP is set per request in proxy.ts. */
export const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

type CspOptions = {
  nonce: string;
  supabaseUrl?: string;
  sentryDsn?: string;
  isDev?: boolean;
};

export function buildContentSecurityPolicy({ nonce, supabaseUrl, sentryDsn, isDev = false }: CspOptions) {
  const supabaseOrigin = originOf(supabaseUrl);
  const connectSources = [
    "'self'",
    supabaseOrigin,
    supabaseOrigin?.replace(/^http/, "ws"), // Supabase Realtime
    originOf(sentryDsn),
    isDev ? "ws:" : null, // Next.js hot reload
  ].filter(Boolean);

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // React renders style="" attributes, which a nonce cannot cover.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src ${connectSources.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
