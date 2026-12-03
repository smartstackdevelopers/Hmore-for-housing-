import Link from "next/link";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { btnSecondary } from "@/components/ui/primitives";
import {
  fetchAuditPack,
  formatAnswer,
  formatDate,
  STATUS_LABEL,
  type AuditPack,
} from "@/lib/residentFilesApi";
import { DENIED_COPY, loadAuditSession } from "../../../_lib";
import { ItemChip, LoadFailure, RatingBadge } from "../../../_components";
import { PrintButton } from "./PrintButton";

const th = "border border-slate-300 bg-slate-50 px-2 py-1.5 text-left text-xs font-semibold text-slate-700";
const td = "border border-slate-300 px-2 py-1.5 align-top text-xs text-slate-900";

export default async function AuditPackPage({ params }: { params: Promise<{ propertyId: string }> }) {
  const { propertyId } = await params;
  const s = await loadAuditSession(`/dashboard/support-audit/property/${propertyId}/pack`);
  if (!s.ok) return <EmptyState {...DENIED_COPY[s.reason]} />;
  if (!s.manager) return <EmptyState title="Audit pack is for managers" description="Ask an organisation admin to print it." />;

  let pack: AuditPack;
  try {
    pack = await fetchAuditPack(s.auth, propertyId);
  } catch (e) {
    return <LoadFailure error={e} retryHref={`/dashboard/support-audit/property/${propertyId}/pack`} />;
  }

  const scanCount = pack.residents.reduce((n, r) => n + r.records.filter((rec) => rec.scan).length, 0);
  const pdfScans = pack.residents.reduce(
    (n, r) => n + r.records.filter((rec) => rec.scan && !rec.scan.content_type.startsWith("image/")).length,
    0,
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/dashboard/support-audit/property/${propertyId}`} className={btnSecondary}>
          Back to property audit
        </Link>
        <div className="flex flex-wrap gap-3">
          {scanCount ? (
            <a href={`/dashboard/support-audit/property/${propertyId}/scans`} className={btnSecondary} download>
              Download signed scans ({scanCount}, ZIP)
            </a>
          ) : null}
          <PrintButton />
        </div>
      </div>
      <div className="no-print rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900">
        <p className="font-semibold">Sending this to the auditor</p>
        <p className="mt-1">
          1. Print or save this page as PDF. 2.{" "}
          {scanCount
            ? `Download the signed scans ZIP (${scanCount} scan${scanCount === 1 ? "" : "s"}, one folder per resident) and send it with the pack.`
            : "No signed scans are attached yet; attach them on each resident's forms."}
          {pdfScans ? ` Photo scans also print inside the pack; the ${pdfScans} PDF scan${pdfScans === 1 ? " is" : "s are"} only in the ZIP.` : ""}
        </p>
      </div>

      <article id="audit-pack" className="space-y-8 rounded-2xl border border-slate-200 bg-white p-8 shadow-card">
        <header className="border-b-4 border-brand-700 pb-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Support audit pack · Confidential</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{pack.property.name}</h1>
          <p className="text-sm text-slate-600">{pack.property.address}</p>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-700">
            <span>As of {formatDate(pack.as_of)}</span>
            <span>
              {pack.summary.current} current · {pack.summary.former} former (last 6 months)
            </span>
            <RatingBadge rating={pack.summary.overall} large />
          </div>
        </header>

        <section className="break-inside-avoid">
          <h2 className="mb-2 text-lg font-bold text-slate-900">Residents list</h2>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Room</th>
                <th className={th}>Phone</th>
                <th className={th}>Moved in</th>
                <th className={th}>Moved out</th>
                <th className={th}>Referral</th>
                <th className={th}>Rating</th>
              </tr>
            </thead>
            <tbody>
              {pack.residents.map(({ resident, audit }) => (
                <tr key={resident.id}>
                  <td className={td}>{resident.name}</td>
                  <td className={td}>{resident.room ?? "—"}</td>
                  <td className={td}>{resident.phone ?? "MISSING"}</td>
                  <td className={td}>{formatDate(audit.move_in_date)}</td>
                  <td className={td}>{formatDate(audit.move_out_date)}</td>
                  <td className={td}>{resident.referral_agency ?? "Direct"}</td>
                  <td className={td}>{audit.rating}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {pack.residents.map(({ resident, audit, records, linked }) => (
          <section key={resident.id} className="pack-resident space-y-4 border-t border-slate-200 pt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900">
                {resident.name}
                <span className="ml-2 text-sm font-normal text-slate-600">
                  {resident.room ? `Room ${resident.room} · ` : ""}
                  {audit.current ? "Current" : `Left ${formatDate(audit.move_out_date)}`}
                </span>
              </h2>
              <RatingBadge rating={audit.rating} />
            </div>

            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Requirement</th>
                  <th className={th}>Status</th>
                  <th className={th}>Detail</th>
                  <th className={th}>Latest</th>
                </tr>
              </thead>
              <tbody>
                {audit.items.map((item) => (
                  <tr key={item.code}>
                    <td className={td}>
                      <strong>{item.code}</strong> {item.title}
                    </td>
                    <td className={td}>
                      <span className="no-print">
                        <ItemChip status={item.status} />
                      </span>
                      <span className="print-only">{STATUS_LABEL[item.status]}</span>
                    </td>
                    <td className={td}>{item.detail ?? (item.count ? `${item.count} on file` : "")}</td>
                    <td className={td}>{formatDate(item.latest_date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {records.map((r) => (
              <div key={r.id} className="break-inside-avoid rounded-lg border border-slate-200 p-4">
                <h3 className="text-sm font-bold text-slate-900">
                  {r.form_code} {r.form_title}
                  <span className="ml-2 font-normal text-slate-600">
                    {formatDate(r.record_date)}
                    {r.review_date ? ` · review by ${formatDate(r.review_date)}` : ""}
                  </span>
                </h3>
                <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5">
                  {(r.fields ?? []).map((f) => (
                    <div key={f.key} className={f.type === "long_text" ? "col-span-2" : ""}>
                      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{f.label}</dt>
                      <dd className="whitespace-pre-wrap text-xs text-slate-900">{formatAnswer(f, r.answers[f.key])}</dd>
                    </div>
                  ))}
                </dl>
                {r.scan ? (
                  r.scan.content_type.startsWith("image/") ? (
                    <figure className="mt-3 border-t border-slate-200 pt-3">
                      <figcaption className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Signed scan
                      </figcaption>
                      {/* Scans come from the private, authenticated scan route; next/image can't use it. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/dashboard/support-audit/resident/${resident.id}/scan/${r.id}`}
                        alt={`Signed scan of ${r.form_code} for ${resident.name}`}
                        className="max-h-[22cm] w-full rounded border border-slate-200 object-contain"
                      />
                    </figure>
                  ) : (
                    <p className="mt-3 border-t border-slate-200 pt-2 text-[11px] text-slate-600">
                      Signed scan (PDF): in the signed scans ZIP, folder for {resident.name}.
                    </p>
                  )
                ) : (
                  <p className="mt-3 border-t border-slate-200 pt-2 text-[11px] text-amber-700">No signed scan attached.</p>
                )}
              </div>
            ))}
            {linked.map((section) => (
              <div key={section.code} className="break-inside-avoid space-y-2">
                <h3 className="text-sm font-bold text-brand-800">
                  {section.code} {section.title}
                  {section.code === "WR-13" || section.code === "WR-14" ? (
                    <span className="ml-2 font-normal text-slate-500">last six months</span>
                  ) : null}
                </h3>
                {section.entries.length === 0 ? (
                  <p className="text-xs text-slate-500">None recorded.</p>
                ) : (
                  section.entries.map((entry, i) => (
                    <div key={i} className="break-inside-avoid rounded-lg border border-slate-200 p-3">
                      <p className="text-xs font-semibold text-slate-900">
                        {formatDate(entry.date)} · {entry.title}
                      </p>
                      {entry.fields.length ? (
                        <dl className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1">
                          {entry.fields.map((f) => (
                            <div key={f.label} className={f.value.length > 60 ? "col-span-2" : ""}>
                              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{f.label}</dt>
                              <dd className="whitespace-pre-wrap text-xs text-slate-900">{f.value}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            ))}
          </section>
        ))}

        <footer className="border-t border-slate-200 pt-3 text-[11px] text-slate-500">
          Confidential: contains personal data. Keep in the office; do not email or remove (UK GDPR).
        </footer>
      </article>
    </div>
  );
}
