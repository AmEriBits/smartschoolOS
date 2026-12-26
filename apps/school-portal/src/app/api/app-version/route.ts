export function GET() {
  return Response.json(
    { version: process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local" },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
