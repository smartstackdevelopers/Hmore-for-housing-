"""RED / AMBER / GREEN support audit for one resident.

``assess`` is pure: it takes a ``ResidentSnapshot`` so the rules can be unit
tested without a database. ``load_snapshots`` builds snapshots from the
existing HMore modules plus resident file records.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models.incidents import Incident
from app.db.models.resident_files import ResidentFileRecord
from app.db.models.scheduling import TenantVisit
from app.db.models.support_ops import DailyLog
from app.db.models.support_plans import SupportPlanReview, TenantSupportPlan
from app.db.models.tenant import Tenant
from app.resident_files.catalogue import FORMS, SESSION_LOOKBACK_MONTHS

ItemStatus = Literal["complete", "partial", "missing", "not_required", "on_file", "none"]
Rating = Literal["GREEN", "AMBER", "RED"]

#: Plan states that count as an agreed support plan (draft does not).
AGREED_PLAN_STATES = {"active", "under_review", "on_hold", "completed"}
OPEN_PLAN_STATES = {"active", "under_review", "on_hold"}
#: A review counts if done within this many days before it was due, or any time after.
REVIEW_GRACE_DAYS = 14


@dataclass
class RecordFact:
    form_code: str
    status: str
    record_date: date
    review_date: date | None = None


@dataclass
class PlanFact:
    status: str
    planned_review_date: date | None


@dataclass
class ResidentSnapshot:
    tenant_id: uuid.UUID
    name: str
    phone: str | None
    room: str | None
    move_in_date: date
    move_out_date: date | None
    referral_agency: str | None
    records: list[RecordFact] = field(default_factory=list)
    plans: list[PlanFact] = field(default_factory=list)
    review_dates: list[date] = field(default_factory=list)
    session_dates: list[date] = field(default_factory=list)
    contact_log_dates: list[date] = field(default_factory=list)
    incident_count: int = 0

    @property
    def current(self) -> bool:
        return self.move_out_date is None


def _fmt(d: date) -> str:
    return d.strftime("%d %b %Y")


def _month_key(d: date) -> tuple[int, int]:
    return (d.year, d.month)


def _month_label(key: tuple[int, int]) -> str:
    return date(key[0], key[1], 1).strftime("%b %Y")


def required_session_months(snap: ResidentSnapshot, today: date) -> list[tuple[int, int]]:
    """Calendar months in the lookback window that need at least one support session."""
    end = snap.move_out_date or today
    y, m = end.year, end.month - (SESSION_LOOKBACK_MONTHS - 1)
    while m <= 0:
        y, m = y - 1, m + 12
    start = max(snap.move_in_date, date(y, m, 1))
    months: list[tuple[int, int]] = []
    cy, cm = start.year, start.month
    while (cy, cm) <= (end.year, end.month):
        months.append((cy, cm))
        cy, cm = (cy + 1, 1) if cm == 12 else (cy, cm + 1)
    # The month in progress is not held against a current resident.
    if snap.current and months and months[-1] == _month_key(today):
        months.pop()
    return months


def assess(snap: ResidentSnapshot, today: date) -> dict[str, Any]:
    items: list[dict[str, Any]] = []
    completed: dict[str, list[RecordFact]] = defaultdict(list)
    drafts: dict[str, int] = defaultdict(int)
    for r in snap.records:
        if r.status == "completed":
            completed[r.form_code].append(r)
        else:
            drafts[r.form_code] += 1
    for lst in completed.values():
        lst.sort(key=lambda r: r.record_date, reverse=True)

    def item(code: str, title: str, status: ItemStatus, detail: str | None = None, count: int = 0, latest: date | None = None) -> None:
        items.append(
            {
                "code": code,
                "title": title,
                "status": status,
                "detail": detail,
                "count": count,
                "latest_date": latest.isoformat() if latest else None,
            }
        )

    def stored_presence(code: str, title: str, has_review: bool) -> None:
        done = completed.get(code, [])
        if not done:
            item(code, title, "missing", "Draft only, not completed" if drafts.get(code) else "Not on file")
            return
        latest = done[0]
        if has_review and snap.current and latest.review_date and latest.review_date < today:
            item(code, title, "partial", f"Review overdue since {_fmt(latest.review_date)}", len(done), latest.record_date)
            return
        item(code, title, "complete", None, len(done), latest.record_date)

    for form in FORMS:
        if form.audit == "pack":
            continue
        code, title = form.code, form.title

        if code == "WR-11":
            agreed = [p for p in snap.plans if p.status in AGREED_PLAN_STATES]
            if not agreed:
                draft_only = any(p.status == "draft" for p in snap.plans)
                item(code, title, "missing", "Draft only, not agreed" if draft_only else "No support plan")
                continue
            open_plans = [p for p in agreed if p.status in OPEN_PLAN_STATES and p.planned_review_date]
            overdue = [p for p in open_plans if p.planned_review_date < today]  # type: ignore[operator]
            if overdue and snap.current:
                due = min(p.planned_review_date for p in overdue)  # type: ignore[type-var]
                item(code, title, "partial", f"Plan review overdue since {_fmt(due)}", len(agreed))
            else:
                item(code, title, "complete", None, len(agreed))
            continue

        if code == "WR-12":
            dues = [p.planned_review_date for p in snap.plans if p.status in OPEN_PLAN_STATES and p.planned_review_date]
            due = min(dues) if dues else None
            count = len(snap.review_dates)
            latest = max(snap.review_dates) if snap.review_dates else None
            if due is None or due > today:
                detail = f"Next review due {_fmt(due)}" if due else "No review due yet"
                item(code, title, "complete" if count else "not_required", detail, count, latest)
            elif any(d >= due - timedelta(days=REVIEW_GRACE_DAYS) for d in snap.review_dates):
                item(code, title, "complete", None, count, latest)
            else:
                item(code, title, "missing", f"Review was due {_fmt(due)}", count, latest)
            continue

        if code == "WR-13":
            months = required_session_months(snap, today)
            covered = {_month_key(d) for d in snap.session_dates}
            gaps = [mo for mo in months if mo not in covered]
            count = len(snap.session_dates)
            latest = max(snap.session_dates) if snap.session_dates else None
            if not months:
                item(code, title, "complete" if count else "not_required", "New resident, first month in progress", count, latest)
            elif not gaps:
                item(code, title, "complete", f"{count} sessions, every month covered", count, latest)
            elif len(gaps) == len(months):
                item(code, title, "missing", f"No sessions recorded for {len(months)} month(s)", count, latest)
            else:
                item(code, title, "partial", "No session in " + ", ".join(_month_label(g) for g in gaps), count, latest)
            continue

        if code == "WR-14":
            count = len(snap.contact_log_dates)
            latest = max(snap.contact_log_dates) if snap.contact_log_dates else None
            item(code, title, "complete" if count else "missing", None if count else "No contact log entries", count, latest)
            continue

        if code == "WR-15":
            n = snap.incident_count
            item(code, title, "on_file" if n else "none", f"{n} on file" if n else "None recorded", n)
            continue

        if form.audit == "always":
            stored_presence(code, title, form.has_review_date)
        elif form.audit == "referral":
            if not snap.referral_agency:
                item(code, title, "not_required", "Direct placement, no external referral")
            else:
                before = len(items)
                stored_presence(code, title, False)
                if items[before]["detail"] is None:
                    items[before]["detail"] = f"Referred by {snap.referral_agency}"
        elif form.audit == "on_exit":
            if snap.current:
                item(code, title, "not_required", "Resident still in accommodation")
            else:
                stored_presence(code, title, False)
        elif form.audit == "if_any":
            done = completed.get(code, [])
            item(
                code,
                title,
                "on_file" if done else "none",
                f"{len(done)} on file" if done else "None recorded",
                len(done),
                done[0].record_date if done else None,
            )

    item(
        "CONTACT",
        "Resident contact phone number",
        "complete" if snap.phone else "missing",
        snap.phone or "No phone number on file",
        1 if snap.phone else 0,
    )

    missing = sum(1 for i in items if i["status"] == "missing")
    rating: Rating = "RED" if missing else ("AMBER" if any(i["status"] == "partial" for i in items) else "GREEN")
    return {
        "tenant_id": str(snap.tenant_id),
        "name": snap.name,
        "phone": snap.phone,
        "room": snap.room,
        "move_in_date": snap.move_in_date.isoformat(),
        "move_out_date": snap.move_out_date.isoformat() if snap.move_out_date else None,
        "current": snap.current,
        "referral_agency": snap.referral_agency,
        "rating": rating,
        "missing_count": missing,
        "items": items,
    }


def _tenant_name(t: Tenant) -> str:
    return t.full_name or t.preferred_name


def load_snapshots(session: Session, organisation_id: uuid.UUID, tenants: list[Tenant]) -> list[ResidentSnapshot]:
    """Build audit snapshots for several tenants with one query per source."""
    if not tenants:
        return []
    ids = [t.id for t in tenants]
    snaps: dict[uuid.UUID, ResidentSnapshot] = {}
    for t in tenants:
        snaps[t.id] = ResidentSnapshot(
            tenant_id=t.id,
            name=_tenant_name(t),
            phone=t.phone,
            room=t.assigned_room.label if t.assigned_room else None,
            move_in_date=t.move_in_date or t.created_at.date(),
            move_out_date=t.move_out_date,
            referral_agency=t.referral_agency,
        )

    for r in session.scalars(
        select(ResidentFileRecord).where(
            ResidentFileRecord.organisation_id == organisation_id, ResidentFileRecord.tenant_id.in_(ids)
        )
    ):
        snaps[r.tenant_id].records.append(RecordFact(r.form_code, r.status, r.record_date, r.review_date))

    for p in session.scalars(
        select(TenantSupportPlan).where(
            TenantSupportPlan.organisation_id == organisation_id, TenantSupportPlan.tenant_id.in_(ids)
        )
    ):
        snaps[p.tenant_id].plans.append(PlanFact(p.status, p.planned_review_date))

    for rv in session.scalars(
        select(SupportPlanReview).where(
            SupportPlanReview.organisation_id == organisation_id,
            SupportPlanReview.tenant_id.in_(ids),
            SupportPlanReview.status == "finalised",
        )
    ):
        snaps[rv.tenant_id].review_dates.append(rv.review_date)

    for v in session.scalars(
        select(TenantVisit).where(
            TenantVisit.organisation_id == organisation_id,
            TenantVisit.tenant_id.in_(ids),
            TenantVisit.status == "completed",
        )
    ):
        snaps[v.tenant_id].session_dates.append((v.completed_at or v.scheduled_at).date())

    for lg in session.scalars(
        select(DailyLog).where(
            DailyLog.organisation_id == organisation_id,
            DailyLog.tenant_id.in_(ids),
            DailyLog.status != "voided",
        )
    ):
        snaps[lg.tenant_id].contact_log_dates.append(lg.log_date)

    for inc in session.scalars(
        select(Incident).where(
            Incident.organisation_id == organisation_id,
            Incident.tenant_id.in_(ids),
            Incident.status != "draft",
        )
    ):
        if inc.tenant_id in snaps:
            snaps[inc.tenant_id].incident_count += 1

    return [snaps[t.id] for t in tenants]
