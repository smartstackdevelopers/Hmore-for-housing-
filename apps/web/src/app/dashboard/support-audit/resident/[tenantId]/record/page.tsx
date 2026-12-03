import Link from "next/link";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { btnPrimary, btnSecondary, Card, inputClass, labelClass, linkClass, StatusChip } from "@/components/ui/primitives";
import {
  fetchForms,
  fetchResidentFile,
  formatAnswer,
  formatDate,
  type FormDef,
  type FormField,
  type ResidentFile,
  type ResidentRecord,
} from "@/lib/residentFilesApi";
import { DENIED_COPY, loadAuditSession } from "../../../_lib";
import { GdprNote, LoadFailure, Notice } from "../../../_components";
import { deleteScanAction, saveRecordAction } from "../../../actions";

function FieldInput({ field, value }: { field: FormField; value: unknown }) {
  const id = `a_${field.key}`;
  const label = (
    <span className={labelClass}>
      {field.label}
      {field.required ? <span className="text-red-600"> *</span> : null}
    </span>
  );
  if (field.type === "yes_no") {
    const current = value === true || value === "yes" ? "yes" : value === false || value === "no" ? "no" : "";
    return (
      <fieldset>
        <legend>{label}</legend>
        <div className="mt-1.5 flex gap-4">
          {["yes", "no"].map((v) => (
            <label key={v} className="inline-flex items-center gap-2 text-sm text-slate-800">
              <input type="radio" name={id} value={v} defaultChecked={current === v} className="h-4 w-4 accent-brand-700" />
              {v === "yes" ? "Yes" : "No"}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  const text = typeof value === "string" ? value : "";
  return (
    <label htmlFor={id} className="block">
      {label}
      {field.type === "long_text" ? (
        <textarea id={id} name={id} aria-label={field.label} rows={3} defaultValue={text} className={`${inputClass} mt-1 h-auto py-2`} />
      ) : field.type === "select" ? (
        <select id={id} name={id} aria-label={field.label} defaultValue={text} className={`${inputClass} mt-1`}>
          <option value="">Choose…</option>
          {(field.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input id={id} name={id} aria-label={field.label} type={field.type === "date" ? "date" : "text"} defaultValue={text} className={`${inputClass} mt-1`} />
      )}
    </label>
  );
}

function ReadOnly({ form, record }: { form: FormDef; record: ResidentRecord }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {form.fields.map((f) => (
        <div key={f.key} className={f.type === "long_text" ? "sm:col-span-2" : ""}>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{f.label}</dt>
          <dd className="mt-1 whitespace-pre-wrap text-sm text-slate-900">{formatAnswer(f, record.answers[f.key])}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function ResidentRecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<{ form?: string; id?: string; error?: string }>;
}) {
  const { tenantId } = await params;
  const { form: formCode = "", id: recordId, error } = await searchParams;
  const backHref = `/dashboard/support-audit/resident/${tenantId}`;
  const s = await loadAuditSession(backHref);
  if (!s.ok) return <EmptyState {...DENIED_COPY[s.reason]} />;

  let forms: FormDef[];
  let file: ResidentFile;
  try {
    [forms, file] = await Promise.all([fetchForms(s.auth), fetchResidentFile(s.auth, tenantId)]);
  } catch (e) {
    return <LoadFailure error={e} retryHref={backHref} />;
  }
  const form = forms.find((f) => f.code === formCode && !f.source);
  if (!form) return <EmptyState title="Form not found" description="Choose a form from the resident file checklist." />;
  const record = recordId ? file.records.find((r) => r.id === recordId && r.form_code === form.code) : undefined;
  if (recordId && !record) return <EmptyState title="Record not found" description="It may have been deleted." />;

  const locked = record?.status === "completed" && !s.manager;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow={`${file.resident.name} · ${form.code}`}
        title={form.title}
        description={
          form.staff_only
            ? "Staff eyes only. Do not share with the resident."
            : "Complete with the resident. Attach the signed paper copy if you have one."
        }
        actions={
          <Link href={backHref} className={btnSecondary}>
            Back to file
          </Link>
        }
      />
      <Notice error={error} />
      <p className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-xs text-brand-800">
        Draft wording: these fields follow the WR form titles and will be matched to the official support pack once a
        readable copy is supplied.
      </p>

      <Card>
        {record ? (
          <div className="mb-5 flex flex-wrap items-center gap-3 text-sm text-slate-600">
            <StatusChip status={record.status} />
            <span>Dated {formatDate(record.record_date)}</span>
            {record.completed_at ? <span>Completed {formatDate(record.completed_at)}</span> : null}
            {record.scan ? (
              <a href={`${backHref}/scan/${record.id}`} target="_blank" rel="noopener noreferrer" className={linkClass}>
                View signed scan ({record.scan.filename})
              </a>
            ) : null}
          </div>
        ) : null}

        {locked && record ? (
          <ReadOnly form={form} record={record} />
        ) : (
          <form action={saveRecordAction} className="space-y-5">
            <input type="hidden" name="tenant_id" value={tenantId} />
            <input type="hidden" name="form_code" value={form.code} />
            {record ? <input type="hidden" name="record_id" value={record.id} /> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <label htmlFor="record_date" className="block">
                <span className={labelClass}>Date of form</span>
                <input id="record_date" name="record_date" type="date" required defaultValue={record?.record_date ?? today} className={`${inputClass} mt-1`} />
              </label>
              {form.has_review_date ? (
                <label htmlFor="review_date" className="block">
                  <span className={labelClass}>Review by</span>
                  <input id="review_date" name="review_date" type="date" defaultValue={record?.review_date ?? ""} className={`${inputClass} mt-1`} />
                </label>
              ) : null}
            </div>
            {form.fields.map((f) => (
              <FieldInput key={f.key} field={f} value={record?.answers[f.key]} />
            ))}
            <label htmlFor="scan" className="block">
              <span className={labelClass}>{record?.scan ? "Replace signed scan" : "Signed scan (PDF or photo)"}</span>
              <input
                id="scan"
                name="scan"
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                className="mt-1 block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700"
              />
            </label>
            <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-4">
              <button type="submit" name="intent" value="completed" className={btnPrimary}>
                Mark as completed
              </button>
              {record?.status !== "completed" ? (
                <button type="submit" name="intent" value="draft" className={btnSecondary}>
                  Save draft
                </button>
              ) : null}
            </div>
            <p className="text-xs text-slate-500">Fields marked * are needed to complete the form. A draft can be saved part-filled.</p>
          </form>
        )}

        {record?.scan && !locked ? (
          <form action={deleteScanAction} className="mt-4">
            <input type="hidden" name="tenant_id" value={tenantId} />
            <input type="hidden" name="record_id" value={record.id} />
            <button type="submit" className="text-sm font-semibold text-red-700 hover:underline">
              Remove signed scan
            </button>
          </form>
        ) : null}
      </Card>
      <GdprNote />
    </div>
  );
}
