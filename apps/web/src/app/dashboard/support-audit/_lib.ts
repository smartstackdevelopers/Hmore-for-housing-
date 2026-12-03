import { readSessionAccessToken } from "@/components/dashboard-home/RoleHome";
import type { ApiAuth } from "@/lib/residentFilesApi";
import { requireAuthenticatedSession } from "@/lib/session";

export const STAFF_ROLES = ["organisation_admin", "super_admin", "support_worker"] as const;
export const MANAGER_ROLES = ["organisation_admin", "super_admin"] as const;

export type AuditSession =
  | { ok: true; auth: ApiAuth; role: string; manager: boolean }
  | { ok: false; reason: "role" | "organisation" | "token" };

/** Session + API credentials for the support audit pages. The API enforces access again. */
export async function loadAuditSession(returnTo: string): Promise<AuditSession> {
  const session = await requireAuthenticatedSession(returnTo);
  const role = session.authorization?.active_role ?? "";
  if (!(STAFF_ROLES as readonly string[]).includes(role)) return { ok: false, reason: "role" };
  const organisationId = session.authorization?.active_organisation_id;
  if (!organisationId) return { ok: false, reason: "organisation" };
  const accessToken = await readSessionAccessToken();
  if (!accessToken) return { ok: false, reason: "token" };
  return {
    ok: true,
    auth: { accessToken, organisationId, role },
    role,
    manager: (MANAGER_ROLES as readonly string[]).includes(role),
  };
}

export const DENIED_COPY: Record<"role" | "organisation" | "token", { title: string; description: string }> = {
  role: {
    title: "Support audit isn't available",
    description: "Resident files are for organisation admins and the resident's support worker.",
  },
  organisation: { title: "Choose an organisation", description: "Select the organisation you're working in." },
  token: { title: "Please sign in again", description: "We couldn't confirm your sign-in." },
};
