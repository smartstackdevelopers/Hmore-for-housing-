"""Resident file records, property support audit and audit pack."""

from __future__ import annotations

import io
import re
import uuid
import zipfile
from datetime import date, datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.audit import events as audit_events
from app.audit.service import AuditOutcome, record_event
from app.db.models.enums import HMoreRole, RecordStatus
from app.db.models.file_metadata import FileMetadata
from app.db.models.property import Property
from app.db.models.resident_files import ResidentFileRecord
from app.db.models.support_ops import CaseAssignment
from app.db.models.tenant import Tenant
from app.org_workflows.form_schema import validate_answers
from app.resident_files.access import (
    assert_resident_file_access,
    get_property_or_404,
    require_audit_access,
)
from app.resident_files.audit import assess, load_snapshots
from app.resident_files.evidence import load_linked_evidence
from app.resident_files.catalogue import (
    FORM_MAP,
    FORMER_RESIDENT_MONTHS,
    FORMS,
    SESSION_LOOKBACK_MONTHS,
    FormDef,
    get_storable_form,
)
from app.resident_files.schemas import (
    ResidentDetailsUpdate,
    ResidentRecordCreate,
    ResidentRecordUpdate,
)
from app.storage import service as file_service
from app.tenancy.context import OrganisationContext

SCAN_RESOURCE_TYPE = "resident_file_record"
RECORD_RESOURCE_TYPE = "resident_file_record"


# --- helpers -----------------------------------------------------------------


def _log(
    session: Session,
    ctx: OrganisationContext,
    *,
    action: str,
    resource_id: uuid.UUID | None,
    summary: str,
    resource_type: str = RECORD_RESOURCE_TYPE,
    metadata: dict[str, Any] | None = None,
) -> None:
    record_event(
        session,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        organisation_id=ctx.organisation_id,
        actor_user_id=ctx.user_id,
        actor_role=ctx.role.value,
        outcome=AuditOutcome.SUCCESS.value,
        summary=summary,
        metadata=metadata or {},
    )


def months_before(d: date, months: int) -> date:
    y, m = d.year, d.month - months
    while m <= 0:
        y, m = y - 1, m + 12
    # Clamp the day for short months (e.g. 31 Mar - 1 month).
    for day in (d.day, 30, 29, 28):
        try:
            return date(y, m, day)
        except ValueError:
            continue
    return date(y, m, 28)


def _validated_answers(form: FormDef, answers: dict[str, Any], *, completed: bool) -> dict[str, Any]:
    schema = form.schema()
    if not completed:
        # Drafts may be saved part-filled: same types, nothing required yet.
        schema = {"fields": [{**f, "required": False} for f in schema["fields"]]}
    return validate_answers(schema, answers)


def _is_manager(ctx: OrganisationContext) -> bool:
    return ctx.role in {HMoreRole.SUPER_ADMIN, HMoreRole.ORGANISATION_ADMIN}


def _assert_can_change(ctx: OrganisationContext, row: ResidentFileRecord) -> None:
    """Completed records are audit evidence: only managers may change or delete them."""
    if row.status == "completed" and not _is_manager(ctx):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Completed records can only be changed by an organisation admin",
        )


def _record_view(row: ResidentFileRecord, scan: FileMetadata | None = None) -> dict[str, Any]:
    form = FORM_MAP.get(row.form_code)
    return {
        "id": str(row.id),
        "tenant_id": str(row.tenant_id),
        "form_code": row.form_code,
        "form_title": form.title if form else row.form_code,
        "status": row.status,
        "record_date": row.record_date.isoformat(),
        "review_date": row.review_date.isoformat() if row.review_date else None,
        "answers": row.answers_json or {},
        "scan": (
            {
                "id": str(scan.id),
                "filename": scan.original_filename,
                "content_type": scan.content_type,
                "size_bytes": scan.size_bytes,
            }
            if scan is not None
            else None
        ),
        "author_user_id": str(row.author_user_id) if row.author_user_id else None,
        "completed_at": row.completed_at.isoformat() if row.completed_at else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def _scan_map(session: Session, rows: list[ResidentFileRecord]) -> dict[uuid.UUID, FileMetadata]:
    ids = [r.scan_file_id for r in rows if r.scan_file_id]
    if not ids:
        return {}
    return {
        f.id: f
        for f in session.scalars(
            select(FileMetadata).where(FileMetadata.id.in_(ids), FileMetadata.status == "active")
        )
    }


def _tenant_view(t: Tenant) -> dict[str, Any]:
    prop = t.assigned_property
    return {
        "id": str(t.id),
        "name": t.full_name or t.preferred_name,
        "preferred_name": t.preferred_name,
        "phone": t.phone,
        "email": t.email,
        "referral_agency": t.referral_agency,
        "move_in_date": t.move_in_date.isoformat() if t.move_in_date else None,
        "move_out_date": t.move_out_date.isoformat() if t.move_out_date else None,
        "room": t.assigned_room.label if t.assigned_room else None,
        "property": _property_view(prop) if prop else None,
    }


def _property_view(p: Property) -> dict[str, Any]:
    return {
        "id": str(p.id),
        "name": p.name,
        "address": ", ".join(x for x in (p.address_line1, p.address_line2, p.city, p.postcode) if x),
    }


def _get_record(session: Session, ctx: OrganisationContext, tenant_id: uuid.UUID, record_id: uuid.UUID) -> ResidentFileRecord:
    row = session.get(ResidentFileRecord, record_id)
    if row is None or row.organisation_id != ctx.organisation_id or row.tenant_id != tenant_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found")
    return row


# --- forms -------------------------------------------------------------------


def list_forms() -> list[dict[str, Any]]:
    return [f.public() for f in FORMS]


# --- resident file -----------------------------------------------------------


def get_resident_file(
    session: Session, ctx: OrganisationContext, tenant_id: uuid.UUID, *, today: date | None = None
) -> dict[str, Any]:
    tenant = assert_resident_file_access(session, ctx, tenant_id)
    today = today or date.today()
    rows = list(
        session.scalars(
            select(ResidentFileRecord)
            .where(
                ResidentFileRecord.organisation_id == ctx.organisation_id,
                ResidentFileRecord.tenant_id == tenant.id,
            )
            .order_by(ResidentFileRecord.record_date.desc(), ResidentFileRecord.created_at.desc())
        )
    )
    scans = _scan_map(session, rows)
    snapshot = load_snapshots(session, ctx.organisation_id, [tenant])[0]
    _log(
        session,
        ctx,
        action=audit_events.RESIDENT_FILE_VIEW,
        resource_type="tenant",
        resource_id=tenant.id,
        summary="Viewed resident file",
    )
    return {
        "resident": _tenant_view(tenant),
        "audit": assess(snapshot, today),
        "records": [_record_view(r, scans.get(r.scan_file_id) if r.scan_file_id else None) for r in rows],
    }


def update_details(
    session: Session, ctx: OrganisationContext, tenant_id: uuid.UUID, body: ResidentDetailsUpdate
) -> dict[str, Any]:
    tenant = assert_resident_file_access(session, ctx, tenant_id)
    changed = body.model_fields_set
    if "phone" in changed:
        tenant.phone = (body.phone or "").strip() or None
    if "referral_agency" in changed:
        tenant.referral_agency = (body.referral_agency or "").strip() or None
    if "move_in_date" in changed:
        tenant.move_in_date = body.move_in_date
    if "move_out_date" in changed:
        tenant.move_out_date = body.move_out_date
    if tenant.move_in_date and tenant.move_out_date and tenant.move_out_date < tenant.move_in_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Move-out date is before move-in date")
    session.add(tenant)
    session.flush()
    _log(
        session,
        ctx,
        action=audit_events.RESIDENT_FILE_DETAILS_UPDATE,
        resource_type="tenant",
        resource_id=tenant.id,
        summary="Updated resident placement details",
        metadata={"fields": sorted(changed)},
    )
    return _tenant_view(tenant)


def _apply_exit(tenant: Tenant, form_code: str, status_value: str, answers: dict[str, Any]) -> None:
    """A completed exit form records the move-out date if none is set yet."""
    if form_code != "WR-20" or status_value != "completed" or tenant.move_out_date:
        return
    raw = answers.get("exit_date")
    if isinstance(raw, str):
        try:
            tenant.move_out_date = date.fromisoformat(raw[:10])
        except ValueError:
            pass


def create_record(
    session: Session, ctx: OrganisationContext, tenant_id: uuid.UUID, body: ResidentRecordCreate
) -> dict[str, Any]:
    tenant = assert_resident_file_access(session, ctx, tenant_id)
    form = get_storable_form(body.form_code)
    if form is None:
        detail = (
            f"{body.form_code} is recorded in {FORM_MAP[body.form_code].source}"
            if body.form_code in FORM_MAP
            else "Unknown form"
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)
    completed = body.status == "completed"
    answers = _validated_answers(form, body.answers, completed=completed)
    row = ResidentFileRecord(
        organisation_id=ctx.organisation_id,
        tenant_id=tenant.id,
        form_code=form.code,
        status=body.status,
        record_date=body.record_date,
        review_date=body.review_date if form.has_review_date else None,
        answers_json=answers,
        author_user_id=ctx.user_id,
        completed_at=datetime.now(timezone.utc) if completed else None,
    )
    session.add(row)
    _apply_exit(tenant, form.code, body.status, answers)
    session.flush()
    _log(
        session,
        ctx,
        action=audit_events.RESIDENT_FILE_RECORD_CREATE,
        resource_id=row.id,
        summary=f"Added {form.code} to resident file",
        metadata={"tenant_id": str(tenant.id), "form_code": form.code, "status": row.status},
    )
    return _record_view(row)


def update_record(
    session: Session,
    ctx: OrganisationContext,
    tenant_id: uuid.UUID,
    record_id: uuid.UUID,
    body: ResidentRecordUpdate,
) -> dict[str, Any]:
    tenant = assert_resident_file_access(session, ctx, tenant_id)
    row = _get_record(session, ctx, tenant.id, record_id)
    _assert_can_change(ctx, row)
    form = get_storable_form(row.form_code)
    if form is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unknown form")
    new_status = body.status or row.status
    if row.status == "completed" and new_status == "draft":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A completed record cannot go back to draft")
    answers = body.answers if body.answers is not None else (row.answers_json or {})
    row.answers_json = _validated_answers(form, answers, completed=new_status == "completed")
    if body.record_date is not None:
        row.record_date = body.record_date
    if "review_date" in body.model_fields_set and form.has_review_date:
        row.review_date = body.review_date
    if new_status == "completed" and row.status != "completed":
        row.completed_at = datetime.now(timezone.utc)
    row.status = new_status
    _apply_exit(tenant, row.form_code, row.status, row.answers_json)
    session.add(row)
    session.flush()
    _log(
        session,
        ctx,
        action=audit_events.RESIDENT_FILE_RECORD_UPDATE,
        resource_id=row.id,
        summary=f"Updated {row.form_code} in resident file",
        metadata={"tenant_id": str(tenant.id), "form_code": row.form_code, "status": row.status},
    )
    scans = _scan_map(session, [row])
    return _record_view(row, scans.get(row.scan_file_id) if row.scan_file_id else None)


def delete_record(session: Session, ctx: OrganisationContext, tenant_id: uuid.UUID, record_id: uuid.UUID) -> None:
    tenant = assert_resident_file_access(session, ctx, tenant_id)
    row = _get_record(session, ctx, tenant.id, record_id)
    _assert_can_change(ctx, row)
    if row.scan_file_id:
        _remove_scan(session, ctx, row)
    form_code = row.form_code
    session.delete(row)
    session.flush()
    _log(
        session,
        ctx,
        action=audit_events.RESIDENT_FILE_RECORD_DELETE,
        resource_id=record_id,
        summary=f"Deleted {form_code} from resident file",
        metadata={"tenant_id": str(tenant.id), "form_code": form_code},
    )


# --- signed paper scans ------------------------------------------------------


def _remove_scan(session: Session, ctx: OrganisationContext, row: ResidentFileRecord) -> None:
    file_id = row.scan_file_id
    row.scan_file_id = None
    session.add(row)
    session.flush()
    if file_id:
        try:
            file_service.delete_file(session, ctx, file_id, allow_protected=True)
        except HTTPException:
            pass  # already gone


def upload_scan(
    session: Session,
    ctx: OrganisationContext,
    tenant_id: uuid.UUID,
    record_id: uuid.UUID,
    *,
    filename: str | None,
    content_type: str | None,
    data: bytes,
) -> dict[str, Any]:
    tenant = assert_resident_file_access(session, ctx, tenant_id)
    row = _get_record(session, ctx, tenant.id, record_id)
    _assert_can_change(ctx, row)
    uploaded = file_service.upload_file(
        session,
        ctx,
        filename=filename,
        declared_content_type=content_type,
        data=data,
        resource_type=SCAN_RESOURCE_TYPE,
        resource_id=str(row.id),
    )
    if row.scan_file_id:
        _remove_scan(session, ctx, row)
    row.scan_file_id = uuid.UUID(uploaded["id"])
    session.add(row)
    session.flush()
    _log(
        session,
        ctx,
        action=audit_events.RESIDENT_FILE_SCAN_UPLOAD,
        resource_id=row.id,
        summary=f"Attached signed scan to {row.form_code}",
        metadata={"tenant_id": str(tenant.id), "file_id": uploaded["id"]},
    )
    scans = _scan_map(session, [row])
    return _record_view(row, scans.get(row.scan_file_id))


def download_scan(
    session: Session, ctx: OrganisationContext, tenant_id: uuid.UUID, record_id: uuid.UUID
) -> tuple[FileMetadata, bytes]:
    tenant = assert_resident_file_access(session, ctx, tenant_id)
    row = _get_record(session, ctx, tenant.id, record_id)
    if not row.scan_file_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No scan attached")
    meta, data = file_service.download_file(session, ctx, row.scan_file_id, allow_protected=True)
    if meta.resource_type != SCAN_RESOURCE_TYPE or meta.resource_id != str(row.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No scan attached")
    _log(
        session,
        ctx,
        action=audit_events.RESIDENT_FILE_SCAN_DOWNLOAD,
        resource_id=row.id,
        summary=f"Viewed signed scan of {row.form_code}",
        metadata={"tenant_id": str(tenant.id), "file_id": str(meta.id)},
    )
    return meta, data


def delete_scan(session: Session, ctx: OrganisationContext, tenant_id: uuid.UUID, record_id: uuid.UUID) -> dict[str, Any]:
    tenant = assert_resident_file_access(session, ctx, tenant_id)
    row = _get_record(session, ctx, tenant.id, record_id)
    _assert_can_change(ctx, row)
    if not row.scan_file_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No scan attached")
    _remove_scan(session, ctx, row)
    _log(
        session,
        ctx,
        action=audit_events.RESIDENT_FILE_SCAN_DELETE,
        resource_id=row.id,
        summary=f"Removed signed scan from {row.form_code}",
        metadata={"tenant_id": str(tenant.id)},
    )
    return _record_view(row)


# --- property audit ----------------------------------------------------------


def _audit_tenants(session: Session, ctx: OrganisationContext, property_id: uuid.UUID, today: date) -> list[Tenant]:
    """Current residents, plus those who left within the former-resident window."""
    cutoff = months_before(today, FORMER_RESIDENT_MONTHS)
    rows = session.scalars(
        select(Tenant)
        .where(
            Tenant.organisation_id == ctx.organisation_id,
            Tenant.assigned_property_id == property_id,
            or_(
                (Tenant.move_out_date.is_(None)) & (Tenant.status == RecordStatus.ACTIVE),
                Tenant.move_out_date >= cutoff,
            ),
        )
        .order_by(Tenant.preferred_name)
    )
    return list(rows)


def _summary(residents: list[dict[str, Any]]) -> dict[str, Any]:
    counts = {"GREEN": 0, "AMBER": 0, "RED": 0}
    for r in residents:
        counts[r["rating"]] += 1
    overall = "RED" if counts["RED"] else ("AMBER" if counts["AMBER"] else "GREEN")
    return {
        "overall": overall if residents else None,
        "counts": counts,
        "current": sum(1 for r in residents if r["current"]),
        "former": sum(1 for r in residents if not r["current"]),
    }


def property_audit(
    session: Session, ctx: OrganisationContext, property_id: uuid.UUID, *, today: date | None = None
) -> dict[str, Any]:
    require_audit_access(ctx)
    prop = get_property_or_404(session, ctx, property_id)
    today = today or date.today()
    tenants = _audit_tenants(session, ctx, prop.id, today)
    residents = [assess(s, today) for s in load_snapshots(session, ctx.organisation_id, tenants)]
    residents.sort(key=lambda r: (not r["current"], r["name"].lower()))
    _log(
        session,
        ctx,
        action=audit_events.SUPPORT_AUDIT_VIEW,
        resource_type="property",
        resource_id=prop.id,
        summary="Viewed property support audit",
    )
    return {
        "property": _property_view(prop),
        "as_of": today.isoformat(),
        "summary": _summary(residents),
        "residents": residents,
    }


def list_audit_properties(session: Session, ctx: OrganisationContext, *, today: date | None = None) -> list[dict[str, Any]]:
    """Properties with at least one resident in the audit window, with their rating."""
    require_audit_access(ctx)
    today = today or date.today()
    props = list(
        session.scalars(
            select(Property)
            .where(Property.organisation_id == ctx.organisation_id, Property.status == RecordStatus.ACTIVE)
            .order_by(Property.name)
        )
    )
    out: list[dict[str, Any]] = []
    for p in props:
        tenants = _audit_tenants(session, ctx, p.id, today)
        residents = [assess(s, today) for s in load_snapshots(session, ctx.organisation_id, tenants)]
        out.append({**_property_view(p), "summary": _summary(residents)})
    return out


_SCAN_EXT = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
_UNSAFE_NAME = re.compile(r"[^A-Za-z0-9 .,()'&-]+")


def _safe_name(text: str, limit: int = 80) -> str:
    cleaned = _UNSAFE_NAME.sub(" ", text)
    return re.sub(r"\s+", " ", cleaned).strip()[:limit] or "file"


def audit_scans_zip(
    session: Session,
    ctx: OrganisationContext,
    property_id: uuid.UUID,
    *,
    today: date | None = None,
) -> tuple[str, bytes, int]:
    """Every signed scan for the property's audit residents, one folder per resident.

    Returns (zip filename, zip bytes, number of scans).
    """
    require_audit_access(ctx)
    prop = get_property_or_404(session, ctx, property_id)
    today = today or date.today()
    tenants = _audit_tenants(session, ctx, prop.id, today)
    tenants.sort(key=lambda t: (t.move_out_date is not None, (t.full_name or t.preferred_name).lower()))
    ids = [t.id for t in tenants]
    rows = (
        list(
            session.scalars(
                select(ResidentFileRecord).where(
                    ResidentFileRecord.organisation_id == ctx.organisation_id,
                    ResidentFileRecord.tenant_id.in_(ids),
                    ResidentFileRecord.scan_file_id.is_not(None),
                )
            )
        )
        if ids
        else []
    )
    order = {f.code: i for i, f in enumerate(FORMS)}
    by_tenant: dict[uuid.UUID, list[ResidentFileRecord]] = {t.id: [] for t in tenants}
    for r in sorted(rows, key=lambda r: (order.get(r.form_code, 99), r.record_date)):
        by_tenant[r.tenant_id].append(r)

    buf = io.BytesIO()
    index = [
        f"Signed scans - {prop.name}",
        f"Prepared {today.strftime('%d %b %Y')}. Confidential: personal data (UK GDPR). Keep secure.",
        "",
    ]
    count = 0
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for n, t in enumerate(tenants, start=1):
            name = t.full_name or t.preferred_name
            status_note = "current" if t.move_out_date is None else f"left {t.move_out_date.isoformat()}"
            folder = f"{n:02d} {_safe_name(name, 60)}"
            index.append(f"{folder} ({status_note})")
            if not by_tenant[t.id]:
                index.append("    no signed scans on file")
            used: set[str] = set()
            for r in by_tenant[t.id]:
                try:
                    meta, data = file_service.download_file(session, ctx, r.scan_file_id, allow_protected=True)
                except HTTPException:
                    index.append(f"    {r.form_code}: scan missing from storage")
                    continue
                if meta.resource_type != SCAN_RESOURCE_TYPE or meta.resource_id != str(r.id):
                    continue
                form = FORM_MAP.get(r.form_code)
                ext = _SCAN_EXT.get(meta.content_type, "bin")
                base = _safe_name(f"{r.form_code} {form.title if form else ''} - {r.record_date.isoformat()}")
                filename, k = f"{base}.{ext}", 2
                while filename in used:
                    filename, k = f"{base} ({k}).{ext}", k + 1
                used.add(filename)
                zf.writestr(f"{folder}/{filename}", data)
                index.append(f"    {filename}")
                count += 1
        index += ["", f"{count} scan(s) in total."]
        zf.writestr("00 Index.txt", "\r\n".join(index))

    _log(
        session,
        ctx,
        action=audit_events.SUPPORT_AUDIT_SCANS,
        resource_type="property",
        resource_id=prop.id,
        summary="Downloaded signed scans for support audit",
        metadata={"residents": len(tenants), "scans": count},
    )
    zip_name = f"Signed scans - {_safe_name(prop.name, 60)} - {today.isoformat()}.zip"
    return zip_name, buf.getvalue(), count


def caseload_residents(session: Session, ctx: OrganisationContext, *, today: date | None = None) -> list[dict[str, Any]]:
    """Residents on the support worker's active caseload, with their audit rating."""
    if ctx.role != HMoreRole.SUPPORT_WORKER:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    today = today or date.today()
    tenants = list(
        session.scalars(
            select(Tenant)
            .join(CaseAssignment, CaseAssignment.tenant_id == Tenant.id)
            .where(
                Tenant.organisation_id == ctx.organisation_id,
                CaseAssignment.organisation_id == ctx.organisation_id,
                CaseAssignment.support_worker_user_id == ctx.user_id,
                CaseAssignment.status == "active",
            )
            .order_by(Tenant.preferred_name)
        ).unique()
    )
    out = []
    for t, snap in zip(tenants, load_snapshots(session, ctx.organisation_id, tenants)):
        result = assess(snap, today)
        out.append(
            {
                **{k: result[k] for k in ("tenant_id", "name", "room", "current", "rating", "missing_count")},
                "property": _property_view(t.assigned_property) if t.assigned_property else None,
            }
        )
    return out


def audit_pack(
    session: Session,
    ctx: OrganisationContext,
    property_id: uuid.UUID,
    *,
    tenant_ids: list[uuid.UUID] | None = None,
    today: date | None = None,
) -> dict[str, Any]:
    """Everything an auditor reads for a property, in one printable document."""
    require_audit_access(ctx)
    prop = get_property_or_404(session, ctx, property_id)
    today = today or date.today()
    tenants = _audit_tenants(session, ctx, prop.id, today)
    if tenant_ids:
        wanted = set(tenant_ids)
        tenants = [t for t in tenants if t.id in wanted]
    snaps = load_snapshots(session, ctx.organisation_id, tenants)
    ids = [t.id for t in tenants]
    rows = (
        list(
            session.scalars(
                select(ResidentFileRecord)
                .where(
                    ResidentFileRecord.organisation_id == ctx.organisation_id,
                    ResidentFileRecord.tenant_id.in_(ids),
                    ResidentFileRecord.status == "completed",
                )
                .order_by(ResidentFileRecord.record_date)
            )
        )
        if ids
        else []
    )
    scans = _scan_map(session, rows)
    by_tenant: dict[uuid.UUID, list[dict[str, Any]]] = {t.id: [] for t in tenants}
    order = {f.code: i for i, f in enumerate(FORMS)}
    for r in sorted(rows, key=lambda r: (order.get(r.form_code, 99), r.record_date)):
        view = _record_view(r, scans.get(r.scan_file_id) if r.scan_file_id else None)
        form = FORM_MAP.get(r.form_code)
        view["fields"] = form.schema()["fields"] if form else []
        by_tenant[r.tenant_id].append(view)

    evidence = load_linked_evidence(
        session,
        ctx.organisation_id,
        ids,
        sessions_since=months_before(today, SESSION_LOOKBACK_MONTHS + FORMER_RESIDENT_MONTHS),
    )

    residents = []
    for t, snap in zip(tenants, snaps):
        # Sessions and contact logs: the six months up to today, or up to move-out for former residents.
        window_start = months_before(t.move_out_date or today, SESSION_LOOKBACK_MONTHS).isoformat()
        linked = []
        for code in ("WR-11", "WR-12", "WR-13", "WR-14", "WR-15"):
            entries = evidence.get(t.id, {}).get(code, [])
            if code in {"WR-13", "WR-14"}:
                entries = [e for e in entries if e["date"] and e["date"] >= window_start]
            linked.append({"code": code, "title": FORM_MAP[code].title, "entries": entries})
        residents.append(
            {
                "resident": _tenant_view(t),
                "audit": assess(snap, today),
                "records": by_tenant[t.id],
                "linked": linked,
            }
        )
    residents.sort(key=lambda r: (not r["audit"]["current"], r["resident"]["name"].lower()))
    _log(
        session,
        ctx,
        action=audit_events.SUPPORT_AUDIT_PACK,
        resource_type="property",
        resource_id=prop.id,
        summary="Opened support audit pack",
        metadata={"residents": len(residents)},
    )
    return {
        "property": _property_view(prop),
        "as_of": today.isoformat(),
        "summary": _summary([r["audit"] for r in residents]),
        "residents": residents,
    }
