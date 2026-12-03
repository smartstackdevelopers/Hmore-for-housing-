"use server";

import { redirect } from "next/navigation";
import { loadAuditSession } from "./_lib";
import { ApiError, fetchForms, rfFetch } from "@/lib/residentFilesApi";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idFrom(formData: FormData, key: string): string {
  const value = String(formData.get(key) ?? "");
  if (!UUID_RE.test(value)) throw new Error(`Invalid ${key}`);
  return value;
}

function residentPath(tenantId: string, params: Record<string, string> = {}): string {
  const qs = new URLSearchParams(params).toString();
  return `/dashboard/support-audit/resident/${tenantId}${qs ? `?${qs}` : ""}`;
}

function message(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return "Something went wrong. Please try again.";
}

async function auth(tenantId: string) {
  const s = await loadAuditSession(residentPath(tenantId));
  if (!s.ok) redirect(residentPath(tenantId, { error: "You don't have access to this resident file." }));
  return s.auth;
}

function optionalText(formData: FormData, key: string): string | null {
  const v = String(formData.get(key) ?? "").trim();
  return v || null;
}

export async function saveDetailsAction(formData: FormData) {
  const tenantId = idFrom(formData, "tenant_id");
  const a = await auth(tenantId);
  let error: string | null = null;
  try {
    await rfFetch(`/tenants/${tenantId}/resident-file/details`, a, {
      method: "PATCH",
      body: {
        phone: optionalText(formData, "phone"),
        referral_agency: optionalText(formData, "referral_agency"),
        move_in_date: optionalText(formData, "move_in_date"),
        move_out_date: optionalText(formData, "move_out_date"),
      },
    });
  } catch (e) {
    error = message(e);
  }
  redirect(residentPath(tenantId, error ? { error } : { saved: "Resident details saved" }));
}

export async function saveRecordAction(formData: FormData) {
  const tenantId = idFrom(formData, "tenant_id");
  const recordId = optionalText(formData, "record_id");
  const formCode = String(formData.get("form_code") ?? "");
  const intent = formData.get("intent") === "completed" ? "completed" : "draft";
  const a = await auth(tenantId);

  const form = (await fetchForms(a)).find((f) => f.code === formCode);
  if (!form) redirect(residentPath(tenantId, { error: "Unknown form" }));

  const answers: Record<string, string> = {};
  for (const field of form.fields) {
    const raw = String(formData.get(`a_${field.key}`) ?? "").trim();
    if (raw) answers[field.key] = raw;
  }
  const body: Record<string, unknown> = {
    status: intent,
    record_date: optionalText(formData, "record_date") ?? new Date().toISOString().slice(0, 10),
    answers,
  };
  if (form.has_review_date) body.review_date = optionalText(formData, "review_date");

  let error: string | null = null;
  let savedId = recordId;
  try {
    if (recordId) {
      if (!UUID_RE.test(recordId)) throw new Error("Invalid record id");
      await rfFetch(`/tenants/${tenantId}/resident-file/records/${recordId}`, a, { method: "PATCH", body });
    } else {
      const created = await rfFetch<{ id: string }>(`/tenants/${tenantId}/resident-file/records`, a, {
        method: "POST",
        body: { form_code: formCode, ...body },
      });
      savedId = created.id;
    }
    const scan = formData.get("scan");
    if (savedId && scan instanceof File && scan.size > 0) {
      const upload = new FormData();
      upload.append("upload", scan, scan.name);
      await rfFetch(`/tenants/${tenantId}/resident-file/records/${savedId}/scan`, a, { method: "POST", form: upload });
    }
  } catch (e) {
    error = message(e).replace(/^Missing required field: (\w+)$/, (_m, key: string) => {
      const label = form.fields.find((f) => f.key === key)?.label ?? key;
      return `Please answer "${label}" before completing the form.`;
    });
  }
  if (error) {
    const params = new URLSearchParams({ form: formCode, error });
    if (savedId) params.set("id", savedId);
    redirect(`/dashboard/support-audit/resident/${tenantId}/record?${params.toString()}`);
  }
  redirect(
    residentPath(tenantId, {
      saved: `${formCode} ${intent === "completed" ? "completed" : "saved as draft"}`,
    }),
  );
}

export async function deleteRecordAction(formData: FormData) {
  const tenantId = idFrom(formData, "tenant_id");
  const recordId = idFrom(formData, "record_id");
  const a = await auth(tenantId);
  let error: string | null = null;
  try {
    await rfFetch(`/tenants/${tenantId}/resident-file/records/${recordId}`, a, { method: "DELETE" });
  } catch (e) {
    error = message(e);
  }
  redirect(residentPath(tenantId, error ? { error } : { saved: "Record deleted" }));
}

export async function deleteScanAction(formData: FormData) {
  const tenantId = idFrom(formData, "tenant_id");
  const recordId = idFrom(formData, "record_id");
  const a = await auth(tenantId);
  let error: string | null = null;
  try {
    await rfFetch(`/tenants/${tenantId}/resident-file/records/${recordId}/scan`, a, { method: "DELETE" });
  } catch (e) {
    error = message(e);
  }
  redirect(residentPath(tenantId, error ? { error } : { saved: "Scan removed" }));
}
