/**
 * Supported accommodation resident files and registered-provider support audit.
 * Server-side only: called from server components and server actions.
 */

import { organisationRequestHeaders } from "@/lib/organisation";

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export type Rating = "GREEN" | "AMBER" | "RED";
export type ItemStatus = "complete" | "partial" | "missing" | "not_required" | "on_file" | "none";

export type ApiAuth = { accessToken: string; organisationId: string; role?: string | null };

export type FormField = {
  key: string;
  label: string;
  type: "short_text" | "long_text" | "date" | "select" | "yes_no" | string;
  required: boolean;
  options?: string[];
  order: number;
};

export type FormDef = {
  code: string;
  title: string;
  audit: string;
  staff_only: boolean;
  has_review_date: boolean;
  repeatable: boolean;
  source: string | null;
  fields: FormField[];
};

export type AuditItem = {
  code: string;
  title: string;
  status: ItemStatus;
  detail: string | null;
  count: number;
  latest_date: string | null;
};

export type ResidentAudit = {
  tenant_id: string;
  name: string;
  phone: string | null;
  room: string | null;
  move_in_date: string;
  move_out_date: string | null;
  current: boolean;
  referral_agency: string | null;
  rating: Rating;
  missing_count: number;
  items: AuditItem[];
};

export type PropertyRef = { id: string; name: string; address: string };

export type ResidentRecord = {
  id: string;
  tenant_id: string;
  form_code: string;
  form_title: string;
  status: "draft" | "completed";
  record_date: string;
  review_date: string | null;
  answers: Record<string, unknown>;
  scan: { id: string; filename: string; content_type: string; size_bytes: number } | null;
  completed_at: string | null;
  updated_at: string | null;
  fields?: FormField[];
};

export type ResidentFile = {
  resident: {
    id: string;
    name: string;
    preferred_name: string;
    phone: string | null;
    email: string | null;
    referral_agency: string | null;
    move_in_date: string | null;
    move_out_date: string | null;
    room: string | null;
    property: PropertyRef | null;
  };
  audit: ResidentAudit;
  records: ResidentRecord[];
};

export type AuditSummary = {
  overall: Rating | null;
  counts: Record<Rating, number>;
  current: number;
  former: number;
};

export type PropertyAudit = {
  property: PropertyRef;
  as_of: string;
  summary: AuditSummary;
  residents: ResidentAudit[];
};

export type AuditPack = {
  property: PropertyRef;
  as_of: string;
  summary: AuditSummary;
  residents: {
    resident: ResidentFile["resident"];
    audit: ResidentAudit;
    records: ResidentRecord[];
    linked: LinkedSection[];
  }[];
};

/** WR-11 ... WR-15 records printed from support plans, reviews, visits, daily logs and incidents. */
export type LinkedSection = {
  code: string;
  title: string;
  entries: { date: string | null; title: string; fields: { label: string; value: string }[] }[];
};

export type CaseloadResident = {
  tenant_id: string;
  name: string;
  room: string | null;
  current: boolean;
  rating: Rating;
  missing_count: number;
  property: PropertyRef | null;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function detailFrom(text: string, status: number): string {
  try {
    const parsed = JSON.parse(text) as { detail?: unknown };
    if (typeof parsed.detail === "string") return parsed.detail;
    if (Array.isArray(parsed.detail)) {
      return parsed.detail
        .map((d: { msg?: string }) => d?.msg)
        .filter(Boolean)
        .join("; ");
    }
  } catch {
    /* not JSON */
  }
  return text || `Request failed (${status})`;
}

export async function rfFetch<T>(
  path: string,
  auth: ApiAuth,
  options: { method?: string; body?: unknown; form?: FormData } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${auth.accessToken}`,
    ...organisationRequestHeaders({ organisationId: auth.organisationId, role: auth.role }),
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${API_BASE}/api/v1${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ApiError(response.status, detailFrom(await response.text(), response.status));
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const fetchForms = (auth: ApiAuth) =>
  rfFetch<{ items: FormDef[] }>("/resident-files/forms", auth).then((r) => r.items);

export const fetchResidentFile = (auth: ApiAuth, tenantId: string) =>
  rfFetch<ResidentFile>(`/tenants/${encodeURIComponent(tenantId)}/resident-file`, auth);

export const fetchAuditProperties = (auth: ApiAuth) =>
  rfFetch<{ items: (PropertyRef & { summary: AuditSummary })[] }>("/support-audit/properties", auth).then(
    (r) => r.items,
  );

export const fetchCaseloadResidents = (auth: ApiAuth) =>
  rfFetch<{ items: CaseloadResident[] }>("/support-audit/my-residents", auth).then((r) => r.items);

export const fetchPropertyAudit = (auth: ApiAuth, propertyId: string) =>
  rfFetch<PropertyAudit>(`/support-audit/properties/${encodeURIComponent(propertyId)}`, auth);

export const fetchAuditPack = (auth: ApiAuth, propertyId: string, tenantIds: string[] = []) => {
  const qs = tenantIds.map((id) => `tenant_id=${encodeURIComponent(id)}`).join("&");
  return rfFetch<AuditPack>(`/support-audit/properties/${encodeURIComponent(propertyId)}/pack${qs ? `?${qs}` : ""}`, auth);
};

/** Display helpers shared by the pages. */
export const RATING_TONE: Record<Rating, "green" | "amber" | "red"> = { GREEN: "green", AMBER: "amber", RED: "red" };

export const STATUS_LABEL: Record<ItemStatus, string> = {
  complete: "On file",
  partial: "Needs attention",
  missing: "Missing",
  not_required: "Not required",
  on_file: "On file",
  none: "None",
};

export const STATUS_TONE: Record<ItemStatus, "green" | "amber" | "red" | "gray" | "blue"> = {
  complete: "green",
  partial: "amber",
  missing: "red",
  not_required: "gray",
  on_file: "blue",
  none: "gray",
};

export const SOURCE_LINK: Record<string, { label: string; href: (tenantId: string) => string }> = {
  support_plans: { label: "Support plans", href: (id) => `/dashboard/support-plans/tenant?tenantId=${id}` },
  support_plan_reviews: { label: "Support plan reviews", href: (id) => `/dashboard/support-plans/tenant?tenantId=${id}` },
  tenant_visits: { label: "Visits", href: () => "/dashboard/visits" },
  daily_logs: { label: "Daily logs", href: () => "/dashboard/daily-logs" },
  incidents: { label: "Incidents", href: () => "/dashboard/incidents" },
};

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d);
}

export function formatAnswer(field: FormField, value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (field.type === "yes_no") return value === true || value === "yes" ? "Yes" : "No";
  if (field.type === "date" && typeof value === "string") return formatDate(value);
  return String(value);
}
