/** The public address of this deployment, for canonical links and feeds. */
export function siteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw =
    env.SITE_URL?.trim() ||
    env.NEXTAUTH_URL?.trim() ||
    (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : "") ||
    (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
    "http://localhost:3000";
  try {
    return new URL(raw).origin;
  } catch {
    return "http://localhost:3000";
  }
}

/** Serializes structured data so that no value can close the script element. */
export function jsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
