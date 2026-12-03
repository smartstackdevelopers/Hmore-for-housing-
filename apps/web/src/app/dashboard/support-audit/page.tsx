import Link from "next/link";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { ErrorState } from "@/components/dashboard/ErrorState";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { Card, DataTable, linkClass, StatCard, StatGrid, Td, Th } from "@/components/ui/primitives";
import {
  fetchAuditProperties,
  fetchCaseloadResidents,
  type AuditSummary,
  type CaseloadResident,
  type PropertyRef,
} from "@/lib/residentFilesApi";
import { DENIED_COPY, loadAuditSession } from "./_lib";
import { GdprNote, RatingBadge } from "./_components";

export default async function SupportAuditPage() {
  const s = await loadAuditSession("/dashboard/support-audit");
  if (!s.ok) return <EmptyState {...DENIED_COPY[s.reason]} />;

  let properties: (PropertyRef & { summary: AuditSummary })[] = [];
  let residents: CaseloadResident[] = [];
  try {
    if (s.manager) properties = await fetchAuditProperties(s.auth);
    else residents = await fetchCaseloadResidents(s.auth);
  } catch (e) {
    return (
      <ErrorState
        description={e instanceof Error ? e.message : "We couldn't load the support audit."}
        retryHref="/dashboard/support-audit"
      />
    );
  }

  const withResidents = properties.filter((p) => p.summary.current + p.summary.former > 0);
  const count = (r: "RED" | "AMBER" | "GREEN") =>
    s.manager
      ? withResidents.filter((p) => p.summary.overall === r).length
      : residents.filter((x) => x.rating === r).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        eyebrow="Records"
        title="Support audit"
        description={
          s.manager
            ? "Resident files checked against the registered provider support audit (WR forms). A missing file is rated RED."
            : "Resident files for people on your caseload. Complete anything marked missing before the audit."
        }
      />

      <StatGrid>
        <StatCard label={s.manager ? "Properties" : "Residents"} value={s.manager ? withResidents.length : residents.length} tone="blue" />
        <StatCard label="Red" value={count("RED")} tone="red" hint="Missing files" />
        <StatCard label="Amber" value={count("AMBER")} tone="amber" hint="Needs attention" />
        <StatCard label="Green" value={count("GREEN")} tone="green" hint="Complete" />
      </StatGrid>

      {s.manager ? (
        <Card padded={false}>
          {withResidents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No residents to audit yet"
                description="Assign residents to a property to start their resident file."
              />
            </div>
          ) : (
            <DataTable caption="Properties and their support audit rating">
              <thead>
                <tr>
                  <Th>Property</Th>
                  <Th>Current</Th>
                  <Th>Left (last 6 months)</Th>
                  <Th>Red / Amber / Green</Th>
                  <Th>Rating</Th>
                </tr>
              </thead>
              <tbody>
                {withResidents.map((p) => (
                  <tr key={p.id}>
                    <Td>
                      <Link href={`/dashboard/support-audit/property/${p.id}`} className={linkClass}>
                        {p.name}
                      </Link>
                      <p className="text-xs text-slate-500">{p.address}</p>
                    </Td>
                    <Td>{p.summary.current}</Td>
                    <Td>{p.summary.former}</Td>
                    <Td>
                      {p.summary.counts.RED} / {p.summary.counts.AMBER} / {p.summary.counts.GREEN}
                    </Td>
                    <Td>
                      <RatingBadge rating={p.summary.overall} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Card>
      ) : (
        <Card padded={false}>
          {residents.length === 0 ? (
            <div className="p-6">
              <EmptyState title="No residents on your caseload" description="Ask your manager to assign residents to you." />
            </div>
          ) : (
            <DataTable caption="Residents on your caseload">
              <thead>
                <tr>
                  <Th>Resident</Th>
                  <Th>Property</Th>
                  <Th>Room</Th>
                  <Th>Missing</Th>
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
                      {!r.current ? <p className="text-xs text-slate-500">Left</p> : null}
                    </Td>
                    <Td>{r.property?.name ?? "—"}</Td>
                    <Td>{r.room ?? "—"}</Td>
                    <Td>{r.missing_count}</Td>
                    <Td>
                      <RatingBadge rating={r.rating} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Card>
      )}
      <GdprNote />
    </div>
  );
}
