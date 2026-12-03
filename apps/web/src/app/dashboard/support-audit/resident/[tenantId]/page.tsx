import Link from "next/link";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { PageHeader } from "@/components/dashboard/PageHeader";
import {
  btnPrimary,
  btnSecondary,
  btnSoft,
  Card,
  CardHeader,
  DataTable,
  inputClass,
  labelClass,
  linkClass,
  StatusChip,
  Td,
  Th,
} from "@/components/ui/primitives";
import {
  fetchForms,
  fetchResidentFile,
  formatDate,
  SOURCE_LINK,
  type FormDef,
  type ResidentFile,
} from "@/lib/residentFilesApi";
import { DENIED_COPY, loadAuditSession } from "../../_lib";
import { FileProgress, GdprNote, ItemChip, LoadFailure, Notice, RatingBadge } from "../../_components";
import { deleteRecordAction, saveDetailsAction } from "../../actions";

export default async function ResidentFilePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { tenantId } = await params;
  const { saved, error } = await searchParams;
  const s = await loadAuditSession(`/dashboard/support-audit/resident/${tenantId}`);
  if (!s.ok) return <EmptyState {...DENIED_COPY[s.reason]} />;

  let file: ResidentFile;
  let forms: FormDef[];
  try {
    [file, forms] = await Promise.all([fetchResidentFile(s.auth, tenantId), fetchForms(s.auth)]);
  } catch (e) {
    return <LoadFailure error={e} retryHref={`/dashboard/support-audit/resident/${tenantId}`} />;
  }

  const { resident, audit, records } = file;
  const formByCode = new Map(forms.map((f) => [f.code, f]));
  const latestByCode = new Map<string, string>();
  for (const r of records) if (!latestByCode.has(r.form_code)) latestByCode.set(r.form_code, r.id);
  const newRecordHref = (code: string) => `/dashboard/support-audit/resident/${tenantId}/record?form=${encodeURIComponent(code)}`;
  const backHref = s.manager && resident.property ? `/dashboard/support-audit/property/${resident.property.id}` : "/dashboard/support-audit";
  const extraForms = forms.filter((f) => !f.source && f.audit === "pack");

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="Resident file"
        title={resident.name}
        description={[resident.property?.name, resident.room ? `Room ${resident.room}` : null, audit.current ? "Current resident" : `Left ${formatDate(resident.move_out_date)}`]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <RatingBadge rating={audit.rating} large />
            <Link href={backHref} className={btnSecondary}>
              Back
            </Link>
          </div>
        }
      />
      <Notice saved={saved} error={error} />
      <FileProgress items={audit.items} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" padded={false}>
          <div className="p-5 pb-0">
            <CardHeader
              title="Audit checklist"
              description={audit.missing_count ? `${audit.missing_count} item(s) missing: the file is rated RED until they are on file.` : "Everything the auditor checks is on file."}
            />
          </div>
          <DataTable caption="Audit checklist">
            <thead>
              <tr>
                <Th>Form</Th>
                <Th>Status</Th>
                <Th>Latest</Th>
                <Th className="text-right">Action</Th>
              </tr>
            </thead>
            <tbody>
              {audit.items.map((item) => {
                const form = formByCode.get(item.code);
                const source = form?.source ? SOURCE_LINK[form.source] : undefined;
                const latest = latestByCode.get(item.code);
                return (
                  <tr key={item.code}>
                    <Td>
                      <p className="font-semibold text-slate-900">
                        {item.code === "CONTACT" ? "Phone" : item.code === "REFERRAL" ? "Referral" : item.code}{" "}
                        <span className="font-normal text-slate-600">{item.title}</span>
                      </p>
                      {item.detail ? <p className="text-xs text-slate-500">{item.detail}</p> : null}
                    </Td>
                    <Td>
                      <ItemChip status={item.status} />
                      {item.count > 1 ? <span className="ml-2 text-xs text-slate-500">×{item.count}</span> : null}
                    </Td>
                    <Td>{formatDate(item.latest_date)}</Td>
                    <Td className="text-right">
                      {item.code === "CONTACT" ? (
                        <a href="#details" className={linkClass}>
                          Edit
                        </a>
                      ) : source ? (
                        <Link href={source.href(resident.id)} className={linkClass}>
                          {source.label}
                        </Link>
                      ) : form && item.status !== "not_required" ? (
                        <span className="inline-flex gap-3">
                          {latest && !form.repeatable ? (
                            <Link href={`/dashboard/support-audit/resident/${tenantId}/record?form=${form.code}&id=${latest}`} className={linkClass}>
                              Open
                            </Link>
                          ) : null}
                          {!latest || form.repeatable ? (
                            <Link href={newRecordHref(form.code)} className={linkClass}>
                              Add
                            </Link>
                          ) : null}
                        </span>
                      ) : null}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        </Card>

        <div className="space-y-6">
          <Card>
            <h2 id="details" className="mb-4 text-base font-semibold text-slate-900">
              Resident details
            </h2>
            <form action={saveDetailsAction} className="space-y-3">
              <input type="hidden" name="tenant_id" value={resident.id} />
              <div>
                <label htmlFor="phone" className={labelClass}>
                  Contact phone number
                </label>
                <input id="phone" name="phone" type="tel" defaultValue={resident.phone ?? ""} className={`${inputClass} mt-1`} />
              </div>
              <div>
                <label htmlFor="referral_agency" className={labelClass}>
                  Referring agency
                </label>
                <input
                  id="referral_agency"
                  name="referral_agency"
                  defaultValue={resident.referral_agency ?? ""}
                  placeholder="Leave blank for a direct placement"
                  className={`${inputClass} mt-1`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="move_in_date" className={labelClass}>
                    Moved in
                  </label>
                  <input id="move_in_date" name="move_in_date" type="date" defaultValue={resident.move_in_date ?? ""} className={`${inputClass} mt-1`} />
                </div>
                <div>
                  <label htmlFor="move_out_date" className={labelClass}>
                    Moved out
                  </label>
                  <input id="move_out_date" name="move_out_date" type="date" defaultValue={resident.move_out_date ?? ""} className={`${inputClass} mt-1`} />
                </div>
              </div>
              <button type="submit" className={`${btnPrimary} w-full`}>
                Save details
              </button>
            </form>
          </Card>

          {extraForms.length ? (
            <Card>
              <CardHeader title="Other pack forms" description="In the support pack but not checked by the audit." />
              <div className="flex flex-wrap gap-2">
                {extraForms.map((f) => (
                  <Link key={f.code} href={newRecordHref(f.code)} className={btnSoft} title={f.title}>
                    {f.code}
                  </Link>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      <Card padded={false}>
        <div className="p-5 pb-0">
          <CardHeader title={`Records on file (${records.length})`} description="Completed records can only be changed by an organisation admin." />
        </div>
        {records.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No records yet. Start with the checklist above.</p>
        ) : (
          <DataTable caption="Records on file">
            <thead>
              <tr>
                <Th>Form</Th>
                <Th>Date</Th>
                <Th>Status</Th>
                <Th>Signed scan</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => {
                const locked = r.status === "completed" && !s.manager;
                return (
                  <tr key={r.id}>
                    <Td>
                      <span className="font-semibold text-slate-900">{r.form_code}</span>{" "}
                      <span className="text-slate-600">{r.form_title}</span>
                      {r.review_date ? <p className="text-xs text-slate-500">Review by {formatDate(r.review_date)}</p> : null}
                    </Td>
                    <Td>{formatDate(r.record_date)}</Td>
                    <Td>
                      <StatusChip status={r.status} />
                    </Td>
                    <Td>
                      {r.scan ? (
                        <a href={`/dashboard/support-audit/resident/${tenantId}/scan/${r.id}`} target="_blank" rel="noopener noreferrer" className={linkClass}>
                          View
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </Td>
                    <Td className="text-right">
                      <span className="inline-flex items-center gap-3">
                        <Link href={`/dashboard/support-audit/resident/${tenantId}/record?form=${r.form_code}&id=${r.id}`} className={linkClass}>
                          {locked ? "View" : "Edit"}
                        </Link>
                        {!locked ? (
                          <form action={deleteRecordAction}>
                            <input type="hidden" name="tenant_id" value={tenantId} />
                            <input type="hidden" name="record_id" value={r.id} />
                            <button type="submit" className="text-sm font-semibold text-red-700 hover:underline">
                              Delete
                            </button>
                          </form>
                        ) : null}
                      </span>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </Card>
      <GdprNote />
    </div>
  );
}
