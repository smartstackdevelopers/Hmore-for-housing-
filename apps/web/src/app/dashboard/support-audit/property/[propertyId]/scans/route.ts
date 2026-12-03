import { NextResponse } from "next/server";
import { loadAuditSession } from "../../../_lib";
import { API_BASE } from "@/lib/residentFilesApi";
import { organisationRequestHeaders } from "@/lib/organisation";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ZIP of every signed scan for a property's audit, streamed through the server (token stays server-side). */
export async function GET(_req: Request, { params }: { params: Promise<{ propertyId: string }> }) {
  const { propertyId } = await params;
  if (!UUID_RE.test(propertyId)) return new NextResponse("Not found", { status: 404 });
  const s = await loadAuditSession(`/dashboard/support-audit/property/${propertyId}/pack`);
  if (!s.ok || !s.manager) return new NextResponse("Access denied", { status: 403 });
  const upstream = await fetch(`${API_BASE}/api/v1/support-audit/properties/${propertyId}/scans`, {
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
      "Content-Type": "application/zip",
      "Content-Disposition": upstream.headers.get("Content-Disposition") ?? 'attachment; filename="signed-scans.zip"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
