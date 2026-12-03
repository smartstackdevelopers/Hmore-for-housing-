import Link from "next/link";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { btnPrimary, btnSecondary, Card, CardHeader, DataTable, linkClass, Td, Th } from "@/components/ui/primitives";
import {
  fetchPropertyAudit,
  formatDate,
  STATUS_LABEL,
  type ItemStatus,
  type PropertyAudit,
  type ResidentAudit,
} from "@/lib/residentFilesApi";
import { DENIED_COPY, loadAuditSession } from "../../_lib";
import { GdprNote, LoadFailure, RatingBadge } from "../../_components";

const DOT: Record<ItemStatus, string> = {
  complete: "bg-emerald-500",
  on_file: "bg-brand-600",
  partial: "bg-amber-500",
  missing: "bg-red-500",
  not_required: "bg-slate-200",
  none: "bg-slate-200",
};

function Checklist({ resident }: { resident: ResidentAudit }) {
  return (
    <ul className="flex min-w-[16rem] flex-wrap gap-1.5" aria-label={`File checklist for ${resident.name}`}>
      {resident.items.map((item) => (
        <li
          key={item.code}
          title={`${item.title}: ${STATUS_LABEL[item.status]}${item.detail ? ` (${item.detail})` : ""}`}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-700"
        >
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT[item.status]}`} />
          {item.code === "REFERRAL" ? "REF" : item.code === "CONTACT" ? "TEL" : item.code.replace("WR-", "")}
          <span className="sr-only">{STATUS_LABEL[item.status]}</span>
        </li>
      ))}
    </ul>
  );
}

function ResidentCards({ residents }: { residents: ResidentAudit[] }) {
  return (
    <ul className="divide-y divide-slate-100 md:hidden">
      {residents.map((r) => (
        <li key={r.tenant_id} className="space-y-2 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/dashboard/support-audit/resident/${r.tenant_id}`} className={linkClass}>
                {r.name}
              </Link>
              <p className="text-xs text-slate-500">
                {r.room ? `Room ${r.room} · ` : ""}
                {r.current ? `Moved in ${formatDate(r.move_in_date)}` : `Left ${formatDate(r.move_out_date)}`}
              </p>
              <p className="text-xs text-slate-600">
                {r.phone ?? <span className="font-semibold text-red-700">Phone missing</span>}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <RatingBadge rating={r.rating} />
              {r.missing_count ? <p className="mt-1 text-xs text-slate-500">{r.missing_count} missing</p> : null}
            </div>
          </div>
          <Checklist resident={r} />
        </li>
      ))}
    </ul>
  );
}

function ResidentRows({ residents }: { residents: ResidentAudit[] }) {
  return (
    <>
    <ResidentCards residents={residents} />
    <div className="hidden md:block">
    <DataTable caption="Residents list">
      <thead>
        <tr>
          <Th>Resident</Th>
          <Th>Room</Th>
          <Th>Phone</Th>
          <Th>Moved in</Th>
          <Th>File checklist</Th>
          <Th>Rating</Th>
        </tr>
      </thead>
      <tbody>
        {residents.map((r) => (
          <tr key={r.tenant_id}>
            <Td>
              <Link href={`/dashboard/support-audit/resident/${r.tenant_id}`} className={linkClass}>
                {r.name}
              </Link>
              {r.referral_agency ? <p className="text-xs text-slate-500">Referred by {r.referral_agency}</p> : null}
              {!r.current ? <p className="text-xs text-slate-500">Left {formatDate(r.move_out_date)}</p> : null}
            </Td>
            <Td>{r.room ?? "—"}</Td>
            <Td>{r.phone ?? <span className="font-semibold text-red-700">Missing</span>}</Td>
            <Td>{formatDate(r.move_in_date)}</Td>
            <Td>
              <Checklist resident={r} />
            </Td>
            <Td>
              <RatingBadge rating={r.rating} />
              {r.missing_count ? <p className="mt-1 text-xs text-slate-500">{r.missing_count} missing</p> : null}
            </Td>
          </tr>
        ))}
      </tbody>
    </DataTable>
    </div>
    </>
  );
}

export default async function PropertyAuditPage({ params }: { params: Promise<{ propertyId: string }> }) {
  const { propertyId } = await params;
  const s = await loadAuditSession(`/dashboard/support-audit/property/${propertyId}`);
  if (!s.ok) return <EmptyState {...DENIED_COPY[s.reason]} />;
  if (!s.manager) {
    return (
      <EmptyState
        title="Property audit is for managers"
        description="Open your residents from the support audit page instead."
      />
    );
  }

  let audit: PropertyAudit;
  try {
    audit = await fetchPropertyAudit(s.auth, propertyId);
  } catch (e) {
    return <LoadFailure error={e} retryHref={`/dashboard/support-audit/property/${propertyId}`} />;
  }

  const current = audit.residents.filter((r) => r.current);
  const former = audit.residents.filter((r) => !r.current);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="Support audit"
        title={audit.property.name}
        description={audit.property.address}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <RatingBadge rating={audit.summary.overall} large />
            <Link href="/dashboard/support-audit" className={btnSecondary}>
              All properties
            </Link>
            <Link href={`/dashboard/support-audit/property/${propertyId}/pack`} className={btnPrimary}>
              Print audit pack
            </Link>
          </div>
        }
      />

      <Card padded={false}>
        <div className="p-5 pb-0">
          <CardHeader
            title={`Current residents (${current.length})`}
            description={`Up-to-date residents list as of ${formatDate(audit.as_of)}. Open a resident for item details.`}
          />
        </div>
        {current.length ? (
          <ResidentRows residents={current} />
        ) : (
          <p className="p-5 text-sm text-slate-500">No current residents.</p>
        )}
      </Card>

      {former.length ? (
        <Card padded={false}>
          <div className="p-5 pb-0">
            <CardHeader
              title={`Former residents, last 6 months (${former.length})`}
              description="The auditor may ask for these files too. Each needs a WR-20 exit form."
            />
          </div>
          <ResidentRows residents={former} />
        </Card>
      ) : null}

      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
        {(["complete", "on_file", "partial", "missing", "not_required"] as ItemStatus[]).map((st) => (
          <span key={st} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT[st]}`} />
            {st === "on_file" ? "On file (if any)" : STATUS_LABEL[st]}
          </span>
        ))}
      </div>
      <GdprNote />
    </div>
  );
}
