import { NextResponse } from "next/server";
import { loadAuditSession } from "../../../../_lib";
import { API_BASE } from "@/lib/residentFilesApi";
import { organisationRequestHeaders } from "@/lib/organisation";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Streams a signed paper scan through the server so the API token never reaches the browser. */
export async function GET(_req: Request, { params }: { params: Promise<{ tenantId: string; recordId: string }> }) {
  const { tenantId, recordId } = await params;
  if (!UUID_RE.test(tenantId) || !UUID_RE.test(recordId)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const s = await loadAuditSession(`/dashboard/support-audit/resident/${tenantId}`);
  if (!s.ok) return new NextResponse("Access denied", { status: 403 });
  const upstream = await fetch(`${API_BASE}/api/v1/tenants/${tenantId}/resident-file/records/${recordId}/scan`, {
    headers: {
      Authorization: `Bearer ${s.auth.accessToken}`,
      ...organisationRequestHeaders({ organisationId: s.auth.organisationId, role: s.auth.role }),
    },
    cache: "no-store",
  });
  if (!upstream.ok) {
    return new NextResponse(upstream.status === 403 ? "Access denied" : "Not found", { status: upstream.status });
  }
  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") ?? "application/octet-stream",
      "Content-Disposition": upstream.headers.get("Content-Disposition") ?? "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
