import { hmoreFetch } from '@/lib/hmore/client';

import { assertCanUseCaseload } from './access';

/** Supported accommodation resident files (Windrush WR forms) and the property support audit. */

export type Rating = 'GREEN' | 'AMBER' | 'RED';
export type ItemStatus = 'complete' | 'partial' | 'missing' | 'not_required' | 'on_file' | 'none';

export type FormField = {
  key: string;
  label: string;
  type: 'short_text' | 'long_text' | 'date' | 'select' | 'yes_no' | string;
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
  status: 'draft' | 'completed';
  record_date: string;
  review_date: string | null;
  answers: Record<string, unknown>;
  scan: { id: string; filename: string; content_type: string; size_bytes: number } | null;
  completed_at: string | null;
  updated_at: string | null;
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

export type CaseloadResident = {
  tenant_id: string;
  name: string;
  room: string | null;
  current: boolean;
  rating: Rating;
  missing_count: number;
  property: PropertyRef | null;
};

export type ResidentDetails = {
  phone?: string | null;
  referral_agency?: string | null;
  move_in_date?: string | null;
  move_out_date?: string | null;
};

export type RecordInput = {
  status: 'draft' | 'completed';
  record_date: string;
  review_date?: string | null;
  answers: Record<string, string>;
};

/** Only organisation admins see the property audit; support workers see their caseload's files. */
export function isAuditManager(role: string | null | undefined): boolean {
  return role === 'organisation_admin';
}

const tenantPath = (tenantId: string) => `/tenants/${encodeURIComponent(tenantId)}/resident-file`;

export function listForms(role: string | null | undefined): Promise<FormDef[]> {
  assertCanUseCaseload(role);
  return hmoreFetch<{ items: FormDef[] }>('/resident-files/forms').then((r) => r.items);
}

export function getResidentFile(role: string | null | undefined, tenantId: string): Promise<ResidentFile> {
  assertCanUseCaseload(role);
  return hmoreFetch<ResidentFile>(tenantPath(tenantId));
}

export function listAuditProperties(role: string | null | undefined): Promise<(PropertyRef & { summary: AuditSummary })[]> {
  assertCanUseCaseload(role);
  return hmoreFetch<{ items: (PropertyRef & { summary: AuditSummary })[] }>('/support-audit/properties').then((r) => r.items);
}

export function listMyResidents(role: string | null | undefined): Promise<CaseloadResident[]> {
  assertCanUseCaseload(role);
  return hmoreFetch<{ items: CaseloadResident[] }>('/support-audit/my-residents').then((r) => r.items);
}

export function getPropertyAudit(role: string | null | undefined, propertyId: string): Promise<PropertyAudit> {
  assertCanUseCaseload(role);
  return hmoreFetch<PropertyAudit>(`/support-audit/properties/${encodeURIComponent(propertyId)}`);
}

export function updateResidentDetails(role: string | null | undefined, tenantId: string, body: ResidentDetails): Promise<unknown> {
  assertCanUseCaseload(role);
  return hmoreFetch(`${tenantPath(tenantId)}/details`, { method: 'PATCH', body });
}

export function createRecord(
  role: string | null | undefined,
  tenantId: string,
  body: RecordInput & { form_code: string },
): Promise<ResidentRecord> {
  assertCanUseCaseload(role);
  return hmoreFetch<ResidentRecord>(`${tenantPath(tenantId)}/records`, { method: 'POST', body });
}

export function updateRecord(
  role: string | null | undefined,
  tenantId: string,
  recordId: string,
  body: RecordInput,
): Promise<ResidentRecord> {
  assertCanUseCaseload(role);
  return hmoreFetch<ResidentRecord>(`${tenantPath(tenantId)}/records/${encodeURIComponent(recordId)}`, { method: 'PATCH', body });
}

export function deleteRecord(role: string | null | undefined, tenantId: string, recordId: string): Promise<unknown> {
  assertCanUseCaseload(role);
  return hmoreFetch(`${tenantPath(tenantId)}/records/${encodeURIComponent(recordId)}`, { method: 'DELETE' });
}

/** Attach a signed scan (photo or PDF) to a record. Replaces any earlier scan. */
export function uploadScan(
  role: string | null | undefined,
  tenantId: string,
  recordId: string,
  file: { uri: string; name: string; mimeType: string; file?: File | null },
): Promise<unknown> {
  assertCanUseCaseload(role);
  const formData = new FormData();
  // Web pickers hand back a real File; native needs the { uri, name, type } shape.
  if (file.file) formData.append('upload', file.file, file.name);
  else formData.append('upload', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  return hmoreFetch(`${tenantPath(tenantId)}/records/${encodeURIComponent(recordId)}/scan`, { method: 'POST', formData });
}

export function deleteScan(role: string | null | undefined, tenantId: string, recordId: string): Promise<unknown> {
  assertCanUseCaseload(role);
  return hmoreFetch(`${tenantPath(tenantId)}/records/${encodeURIComponent(recordId)}/scan`, { method: 'DELETE' });
}

/** Display helpers. */
export const RATING_TONE: Record<Rating, 'green' | 'amber' | 'red'> = { GREEN: 'green', AMBER: 'amber', RED: 'red' };

export const STATUS_LABEL: Record<ItemStatus, string> = {
  complete: 'On file',
  partial: 'Needs attention',
  missing: 'Missing',
  not_required: 'Not required',
  on_file: 'On file',
  none: 'None',
};

export const STATUS_TONE: Record<ItemStatus, 'green' | 'amber' | 'red' | 'gray' | 'blue'> = {
  complete: 'green',
  partial: 'amber',
  missing: 'red',
  not_required: 'gray',
  on_file: 'blue',
  none: 'gray',
};

/** Where WR-11 to WR-15 are recorded in this app (they are not typed in here). */
export const SOURCE_LABEL: Record<string, string> = {
  support_plans: 'Recorded in support plans',
  support_plan_reviews: 'Recorded in support plan reviews',
  tenant_visits: 'Recorded as visits',
  daily_logs: 'Recorded as daily logs',
  incidents: 'Recorded as incidents',
};

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Answer as the text the form shows: yes/no fields store "yes" or "no". */
export function answerText(field: FormField, value: unknown): string {
  if (value === undefined || value === null) return '';
  if (field.type === 'yes_no') return value === true || value === 'yes' ? 'yes' : value === false || value === 'no' ? 'no' : '';
  return String(value);
}
