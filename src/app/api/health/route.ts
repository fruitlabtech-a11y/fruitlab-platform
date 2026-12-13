// Simple health check for uptime monitors. Returns no secrets and no data.
export function GET() {
  return Response.json({ status: "ok", time: new Date().toISOString() });
}
