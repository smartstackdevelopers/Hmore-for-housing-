"""Records from existing HMore modules, laid out as WR-11 ... WR-15 for the audit pack.

The auditor needs the documents themselves, not only a "on file" tick, so the
pack prints each linked record. Internal staff notes are never included.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import date, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models.incidents import Incident
from app.db.models.scheduling import TenantVisit
from app.db.models.support_ops import DailyLog
from app.db.models.support_plans import SupportPlanReview, TenantSupportPlan

Entry = dict[str, Any]


def _text(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, (list, tuple)):
        value = "; ".join(str(v) for v in value if v not in (None, ""))
    elif isinstance(value, dict):
        value = "; ".join(f"{k}: {v}" for k, v in value.items() if v not in (None, ""))
    elif isinstance(value, datetime):
        value = value.date().isoformat()
    elif isinstance(value, date):
        value = value.isoformat()
    text = str(value).strip()
    return text or None


def _entry(when: date | datetime | None, title: str, fields: list[tuple[str, Any]]) -> Entry:
    day = when.date() if isinstance(when, datetime) else when
    return {
        "date": day.isoformat() if day else None,
        "title": title,
        "fields": [{"label": label, "value": v} for label, raw in fields if (v := _text(raw))],
    }


def load_linked_evidence(
    session: Session,
    organisation_id: uuid.UUID,
    tenant_ids: list[uuid.UUID],
    *,
    sessions_since: date,
) -> dict[uuid.UUID, dict[str, list[Entry]]]:
    """Per tenant: {"WR-11": [...], "WR-12": [...], ...}, oldest first."""
    out: dict[uuid.UUID, dict[str, list[Entry]]] = defaultdict(lambda: defaultdict(list))
    if not tenant_ids:
        return out

    for p in session.scalars(
        select(TenantSupportPlan)
        .where(
            TenantSupportPlan.organisation_id == organisation_id,
            TenantSupportPlan.tenant_id.in_(tenant_ids),
            TenantSupportPlan.status != "draft",
        )
        .order_by(TenantSupportPlan.start_date)
    ):
        out[p.tenant_id]["WR-11"].append(
            _entry(
                p.start_date,
                f"{p.reference_number} {p.title} (v{p.version_number})",
                [
                    ("Status", p.status.replace("_", " ")),
                    ("Start date", p.start_date),
                    ("Planned review", p.planned_review_date),
                    ("Support objectives", p.support_objectives),
                    ("Description", p.description),
                    ("Summary for resident", p.tenant_summary),
                ],
            )
        )

    for r in session.scalars(
        select(SupportPlanReview)
        .where(
            SupportPlanReview.organisation_id == organisation_id,
            SupportPlanReview.tenant_id.in_(tenant_ids),
            SupportPlanReview.status == "finalised",
        )
        .order_by(SupportPlanReview.review_date)
    ):
        out[r.tenant_id]["WR-12"].append(
            _entry(
                r.review_date,
                f"{r.reference_number} {r.review_type.replace('_', ' ')} review",
                [
                    ("Progress", r.progress_summary),
                    ("Achievements", r.achievements),
                    ("Challenges", r.challenges),
                    ("Recommended actions", r.recommended_actions),
                    ("Plan changes", r.required_plan_changes),
                    ("Next review", r.next_review_date),
                ],
            )
        )

    for v in session.scalars(
        select(TenantVisit)
        .where(
            TenantVisit.organisation_id == organisation_id,
            TenantVisit.tenant_id.in_(tenant_ids),
            TenantVisit.status == "completed",
        )
        .order_by(TenantVisit.scheduled_at)
    ):
        when = v.completed_at or v.scheduled_at
        if when.date() < sessions_since:
            continue
        out[v.tenant_id]["WR-13"].append(
            _entry(
                when,
                v.purpose,
                [("Type", v.visit_type.replace("_", " ")), ("Location", v.location), ("Outcome", v.outcome)],
            )
        )

    for lg in session.scalars(
        select(DailyLog)
        .where(
            DailyLog.organisation_id == organisation_id,
            DailyLog.tenant_id.in_(tenant_ids),
            DailyLog.status != "voided",
            DailyLog.log_date >= sessions_since,
        )
        .order_by(DailyLog.log_date)
    ):
        out[lg.tenant_id]["WR-14"].append(
            _entry(
                lg.log_date,
                (lg.activity_category or "Contact").replace("_", " ").capitalize(),
                [
                    ("Contact type", lg.interaction_type),
                    ("Summary", lg.summary),
                    ("Next action", lg.next_action),
                ],
            )
        )

    for inc in session.scalars(
        select(Incident)
        .where(
            Incident.organisation_id == organisation_id,
            Incident.tenant_id.in_(tenant_ids),
            Incident.status != "draft",
        )
        .order_by(Incident.occurred_at)
    ):
        if inc.tenant_id is None:
            continue
        out[inc.tenant_id]["WR-15"].append(
            _entry(
                inc.occurred_at,
                f"{inc.reference_number} {inc.title}",
                [
                    ("Category", inc.category),
                    ("Severity", inc.severity),
                    ("Status", inc.status),
                    ("Location", inc.location),
                    ("What happened", inc.description),
                    ("Immediate actions", inc.immediate_actions),
                    ("Resolution", inc.resolution_notes),
                ],
            )
        )
    return out
