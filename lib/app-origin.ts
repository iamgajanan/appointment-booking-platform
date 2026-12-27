/** The site's own address, for links in emails. Production never trusts the request's Host header. */
export function getAppOrigin(request: Request) {
  const productionHost = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined;
  return productionHost ? `https://${productionHost}` : new URL(request.url).origin;
}
