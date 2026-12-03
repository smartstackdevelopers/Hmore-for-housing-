import { EmptyState } from "@/components/dashboard/EmptyState";
import { ErrorState } from "@/components/dashboard/ErrorState";
import { StatusChip } from "@/components/ui/primitives";
import {
  ApiError,
  RATING_TONE,
  STATUS_LABEL,
  STATUS_TONE,
  type AuditItem,
  type ItemStatus,
  type Rating,
} from "@/lib/residentFilesApi";

export function RatingBadge({ rating, large = false }: { rating: Rating | null; large?: boolean }) {
  if (!rating) return <StatusChip tone="gray">No residents</StatusChip>;
  if (!large) return <StatusChip tone={RATING_TONE[rating]}>{rating}</StatusChip>;
  const cls: Record<Rating, string> = {
    GREEN: "bg-emerald-600",
    AMBER: "bg-amber-500",
    RED: "bg-red-600",
  };
  return (
    <span className={`inline-flex items-center rounded-lg px-3 py-1.5 text-sm font-bold tracking-wide text-white ${cls[rating]}`}>
      {rating}
    </span>
  );
}

export function ItemChip({ status }: { status: ItemStatus }) {
  return <StatusChip tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</StatusChip>;
}

export function Notice({ saved, error }: { saved?: string; error?: string }) {
  if (error) {
    return (
      <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
        {error}
      </p>
    );
  }
  if (saved) {
    return (
      <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
        {saved}
      </p>
    );
  }
  return null;
}

/** Friendly state for API errors: access denied and not found get plain words, not "Something went wrong". */
export function LoadFailure({ error, retryHref }: { error: unknown; retryHref: string }) {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 403) {
    return (
      <EmptyState
        title="You don't have access to this file"
        description="Resident files are open to organisation admins and the resident's assigned support worker."
      />
    );
  }
  if (status === 404) {
    return <EmptyState title="Not found" description="This resident or property doesn't exist, or was removed." />;
  }
  return (
    <ErrorState
      description={error instanceof Error ? error.message : "We couldn't load this page. Please try again."}
      retryHref={retryHref}
    />
  );
}

/** Blue progress bar: how many audit items are on file. */
export function FileProgress({ items }: { items: AuditItem[] }) {
  const counted = items.filter((i) => i.status !== "not_required" && i.status !== "none" && i.status !== "on_file");
  const done = counted.filter((i) => i.status === "complete").length;
  const partial = counted.filter((i) => i.status === "partial").length;
  const missing = counted.length - done - partial;
  const pct = counted.length ? Math.round((done / counted.length) * 100) : 100;
  return (
    <div className="rounded-2xl border border-brand-100 bg-gradient-to-r from-brand-700 to-brand-600 p-5 text-white shadow-card">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-100">File completeness</p>
          <p className="mt-1 text-3xl font-bold">{pct}%</p>
        </div>
        <p className="text-sm text-brand-50">
          {done} of {counted.length} on file · {partial} need attention · {missing} missing
        </p>
      </div>
      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/25"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="File completeness"
      >
        <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function GdprNote() {
  return (
    <p className="text-xs text-slate-500">
      Resident files are confidential. Show them to the auditor on screen or as a printed pack in the office; do not
      send or remove them from the office.
    </p>
  );
}
