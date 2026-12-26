import { getDeploymentVersion } from "@/lib/deployment-version";

export function GET() {
  return Response.json(
    { version: getDeploymentVersion() },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
