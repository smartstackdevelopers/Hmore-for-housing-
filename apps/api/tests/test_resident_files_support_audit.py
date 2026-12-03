"""Supported accommodation resident file and registered-provider support audit."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.db.models.enums import HMoreRole, MembershipStatus, RecordStatus
from app.rbac.context import AuthorizationContext, MembershipView
from app.resident_files.audit import (
    PlanFact,
    RecordFact,
    ResidentSnapshot,
    assess,
    required_session_months,
)
from app.resident_files.catalogue import FORMS, get_storable_form
from app.tenancy.context import OrganisationContext

TODAY = date(2026, 12, 3)
ALWAYS_STORED = ["WR-1", "WR-2", "WR-3", "WR-5", "WR-9", "WR-10", "WR-19"]


def _snap(**kw) -> ResidentSnapshot:
    base = dict(
        tenant_id=uuid.uuid4(),
        name="Sam Resident",
        phone="07700 900000",
        room="Room 1",
        move_in_date=date(2026, 1, 10),
        move_out_date=None,
        referral_agency=None,
    )
    base.update(kw)
    return ResidentSnapshot(**base)


def _complete_snap(**kw) -> ResidentSnapshot:
    s = _snap(**kw)
    s.records = [RecordFact(code, "completed", date(2026, 1, 10)) for code in ALWAYS_STORED]
    s.plans = [PlanFact("active", date(2027, 1, 10))]
    s.review_dates = [date(2026, 7, 1)]
    s.session_dates = [date(2026, m, 15) for m in range(1, 12)]
    s.contact_log_dates = [date(2026, 11, 20)]
    return s


def _status(result: dict, code: str) -> str:
    return next(i["status"] for i in result["items"] if i["code"] == code)


# --- pure rules -----------------------------------------------------------------


def test_catalogue_linked_forms_are_not_storable() -> None:
    for code in ("WR-11", "WR-12", "WR-13", "WR-14", "WR-15"):
        assert get_storable_form(code) is None
    assert get_storable_form("WR-1") is not None
    assert get_storable_form("NOPE") is None
    codes = [f.code for f in FORMS]
    assert len(codes) == len(set(codes))


def test_complete_file_is_green() -> None:
    result = assess(_complete_snap(), TODAY)
    assert result["rating"] == "GREEN", [i for i in result["items"] if i["status"] in {"missing", "partial"}]
    assert _status(result, "REFERRAL") == "not_required"
    assert _status(result, "WR-20") == "not_required"
    assert _status(result, "WR-15") == "none"


def test_missing_form_or_phone_is_red() -> None:
    s = _complete_snap()
    s.records = [r for r in s.records if r.form_code != "WR-3"]
    result = assess(s, TODAY)
    assert result["rating"] == "RED"
    assert _status(result, "WR-3") == "missing"

    s = _complete_snap(phone=None)
    result = assess(s, TODAY)
    assert result["rating"] == "RED"
    assert _status(result, "CONTACT") == "missing"


def test_draft_does_not_count() -> None:
    s = _complete_snap()
    s.records = [r if r.form_code != "WR-1" else RecordFact("WR-1", "draft", r.record_date) for r in s.records]
    result = assess(s, TODAY)
    item = next(i for i in result["items"] if i["code"] == "WR-1")
    assert item["status"] == "missing"
    assert "Draft" in item["detail"]


def test_referral_required_only_for_agency_referrals() -> None:
    s = _complete_snap(referral_agency="City Council")
    assert _status(assess(s, TODAY), "REFERRAL") == "missing"
    s.records.append(RecordFact("REFERRAL", "completed", date(2026, 1, 5)))
    result = assess(s, TODAY)
    assert _status(result, "REFERRAL") == "complete"


def test_session_gap_is_amber_and_current_month_ignored() -> None:
    s = _complete_snap()
    s.session_dates = [d for d in s.session_dates if d.month != 9]
    result = assess(s, TODAY)
    assert result["rating"] == "AMBER"
    item = next(i for i in result["items"] if i["code"] == "WR-13")
    assert item["status"] == "partial"
    assert "Sep 2026" in item["detail"]
    months = required_session_months(s, TODAY)
    assert (2026, 12) not in months
    assert len(months) == 5  # Jul..Nov


def test_no_sessions_is_red() -> None:
    s = _complete_snap()
    s.session_dates = []
    assert _status(assess(s, TODAY), "WR-13") == "missing"


def test_overdue_plan_and_missed_review() -> None:
    s = _complete_snap()
    s.plans = [PlanFact("active", date(2026, 10, 1))]
    s.review_dates = [date(2026, 3, 1)]
    result = assess(s, TODAY)
    assert _status(result, "WR-11") == "partial"
    assert _status(result, "WR-12") == "missing"
    assert result["rating"] == "RED"

    s.review_dates.append(date(2026, 9, 25))  # within grace before due date
    assert _status(assess(s, TODAY), "WR-12") == "complete"


def test_draft_plan_is_missing() -> None:
    s = _complete_snap()
    s.plans = [PlanFact("draft", None)]
    assert _status(assess(s, TODAY), "WR-11") == "missing"


def test_risk_review_overdue_is_amber() -> None:
    s = _complete_snap()
    s.records = [
        RecordFact(r.form_code, r.status, r.record_date, date(2026, 6, 1) if r.form_code == "WR-9" else None)
        for r in s.records
    ]
    result = assess(s, TODAY)
    assert _status(result, "WR-9") == "partial"
    assert result["rating"] == "AMBER"


def test_former_resident_needs_exit_form() -> None:
    s = _complete_snap(move_out_date=date(2026, 10, 20))
    s.session_dates = [date(2026, m, 15) for m in range(1, 11)]
    result = assess(s, TODAY)
    assert result["current"] is False
    assert _status(result, "WR-20") == "missing"
    s.records.append(RecordFact("WR-20", "completed", date(2026, 10, 20)))
    assert assess(s, TODAY)["rating"] == "GREEN"


def test_letters_and_incidents_only_listed() -> None:
    s = _complete_snap()
    s.records.append(RecordFact("WR-17", "completed", date(2026, 8, 1)))
    s.incident_count = 2
    result = assess(s, TODAY)
    assert _status(result, "WR-17") == "on_file"
    assert _status(result, "WR-16") == "none"
    assert _status(result, "WR-15") == "on_file"
    assert result["rating"] == "GREEN"


# --- database flow ----------------------------------------------------------------


def _ctx(role: HMoreRole, org_id: uuid.UUID, user_id: uuid.UUID) -> OrganisationContext:
    user = SimpleNamespace(
        id=user_id,
        authorization_version=1,
        external_subject=f"auth0|{uuid.uuid4()}",
        email="u@example.com",
        display_name="U",
    )
    authz = AuthorizationContext(
        user=user,  # type: ignore[arg-type]
        memberships=[
            MembershipView(
                membership_id=uuid.uuid4(),
                role=role,
                organisation_id=org_id,
                status=MembershipStatus.ACTIVE,
            )
        ],
        active_organisation_id=org_id,
        active_role=role,
    )
    return OrganisationContext(
        user=user,  # type: ignore[arg-type]
        organisation_id=org_id,
        role=role,
        authorization=authz,
    )


@pytest.mark.postgres
def test_resident_file_flow_and_access(db_session, unique_suffix: str) -> None:
    from app.db.models import Organisation, OrganisationMembership, Property, Tenant, User
    from app.db.models.support_ops import CaseAssignment
    from app.resident_files import service as rf
    from app.resident_files.schemas import (
        ResidentDetailsUpdate,
        ResidentRecordCreate,
        ResidentRecordUpdate,
    )
    from app.tenancy.session_rls import apply_organisation_rls, apply_platform_rls_bypass

    apply_platform_rls_bypass(db_session)
    org = Organisation(name="WR Org", slug=f"wr-{unique_suffix}")
    other_org = Organisation(name="Other Org", slug=f"wr-other-{unique_suffix}")
    users = {
        name: User(
            email=f"{name}-{unique_suffix}@example.com",
            display_name=name,
            external_subject=f"auth0|{uuid.uuid4()}",
        )
        for name in ("admin", "worker", "stranger", "landlord")
    }
    db_session.add_all([org, other_org, *users.values()])
    db_session.flush()
    prop = Property(
        organisation_id=org.id,
        name="16 Moor Lane",
        address_line1="16 Moor Lane",
        city="Leeds",
        postcode="LS1 1AA",
        status=RecordStatus.ACTIVE,
    )
    db_session.add(prop)
    db_session.flush()
    resident = Tenant(
        organisation_id=org.id,
        preferred_name="Jordan",
        full_name="Jordan Example",
        status=RecordStatus.ACTIVE,
        assigned_property_id=prop.id,
        move_in_date=date.today() - timedelta(days=90),
    )
    left = Tenant(
        organisation_id=org.id,
        preferred_name="Alex",
        status=RecordStatus.ARCHIVED,
        assigned_property_id=prop.id,
        move_in_date=date.today() - timedelta(days=400),
        move_out_date=date.today() - timedelta(days=30),
    )
    long_gone = Tenant(
        organisation_id=org.id,
        preferred_name="Old",
        status=RecordStatus.ARCHIVED,
        assigned_property_id=prop.id,
        move_in_date=date.today() - timedelta(days=900),
        move_out_date=date.today() - timedelta(days=400),
    )
    db_session.add_all([resident, left, long_gone])
    db_session.flush()
    db_session.add_all(
        [
            OrganisationMembership(
                user_id=users["admin"].id,
                organisation_id=org.id,
                role=HMoreRole.ORGANISATION_ADMIN,
                status=MembershipStatus.ACTIVE,
            ),
            OrganisationMembership(
                user_id=users["worker"].id,
                organisation_id=org.id,
                role=HMoreRole.SUPPORT_WORKER,
                status=MembershipStatus.ACTIVE,
            ),
            OrganisationMembership(
                user_id=users["stranger"].id,
                organisation_id=org.id,
                role=HMoreRole.SUPPORT_WORKER,
                status=MembershipStatus.ACTIVE,
            ),
            CaseAssignment(
                organisation_id=org.id,
                tenant_id=resident.id,
                support_worker_user_id=users["worker"].id,
                assigned_by_user_id=users["admin"].id,
                status="active",
                assigned_at=datetime.now(timezone.utc),
            ),
        ]
    )
    db_session.flush()
    apply_organisation_rls(db_session, org.id)
    admin = _ctx(HMoreRole.ORGANISATION_ADMIN, org.id, users["admin"].id)
    worker = _ctx(HMoreRole.SUPPORT_WORKER, org.id, users["worker"].id)
    stranger = _ctx(HMoreRole.SUPPORT_WORKER, org.id, users["stranger"].id)
    landlord = _ctx(HMoreRole.LANDLORD, org.id, users["landlord"].id)
    foreign_admin = _ctx(HMoreRole.ORGANISATION_ADMIN, other_org.id, users["admin"].id)

    # Empty file is RED; phone missing.
    file0 = rf.get_resident_file(db_session, worker, resident.id)
    assert file0["audit"]["rating"] == "RED"
    assert file0["resident"]["property"]["name"] == "16 Moor Lane"

    # Access: only caseload worker and managers.
    for ctx in (stranger, landlord):
        with pytest.raises(HTTPException) as exc:
            rf.get_resident_file(db_session, ctx, resident.id)
        assert exc.value.status_code == 403
    with pytest.raises(HTTPException):
        rf.property_audit(db_session, worker, prop.id)
    with pytest.raises(HTTPException):
        rf.property_audit(db_session, foreign_admin, prop.id)

    rf.update_details(db_session, worker, resident.id, ResidentDetailsUpdate(phone=" 07700 900123 "))
    db_session.refresh(resident)
    assert resident.phone == "07700 900123"

    # Linked forms are refused; unknown answers refused; drafts may be partial.
    with pytest.raises(HTTPException):
        rf.create_record(
            db_session, worker, resident.id, ResidentRecordCreate(form_code="WR-13", record_date=date.today())
        )
    with pytest.raises(HTTPException):
        rf.create_record(
            db_session,
            worker,
            resident.id,
            ResidentRecordCreate(form_code="WR-3", status="completed", record_date=date.today(), answers={}),
        )
    draft = rf.create_record(
        db_session,
        worker,
        resident.id,
        ResidentRecordCreate(form_code="WR-3", record_date=date.today(), answers={"escape_routes": "yes"}),
    )
    assert draft["status"] == "draft"
    fire_answers = {
        "escape_routes": "yes",
        "assembly_point": "yes",
        "alarms_explained": "yes",
        "fire_doors": "yes",
        "no_smoking": "yes",
        "resident_signed": "yes",
        "staff_name": "Pat Worker",
    }
    done = rf.update_record(
        db_session,
        worker,
        resident.id,
        uuid.UUID(draft["id"]),
        ResidentRecordUpdate(status="completed", answers=fire_answers),
    )
    assert done["status"] == "completed" and done["completed_at"]

    # Completed evidence is locked for workers, editable by managers.
    with pytest.raises(HTTPException) as exc:
        rf.delete_record(db_session, worker, resident.id, uuid.UUID(done["id"]))
    assert exc.value.status_code == 403
    with pytest.raises(HTTPException):
        rf.update_record(
            db_session, admin, resident.id, uuid.UUID(done["id"]), ResidentRecordUpdate(status="draft")
        )

    file1 = rf.get_resident_file(db_session, admin, resident.id)
    assert next(i for i in file1["audit"]["items"] if i["code"] == "WR-3")["status"] == "complete"
    assert next(i for i in file1["audit"]["items"] if i["code"] == "CONTACT")["status"] == "complete"

    # Exit form sets move-out date for the former resident.
    rf.create_record(
        db_session,
        admin,
        left.id,
        ResidentRecordCreate(
            form_code="WR-20",
            status="completed",
            record_date=date.today(),
            answers={"exit_date": "2026-11-01", "reason": "Planned move-on", "staff_name": "Admin"},
        ),
    )

    audit = rf.property_audit(db_session, admin, prop.id)
    names = [r["name"] for r in audit["residents"]]
    assert names == ["Jordan Example", "Alex"]  # current first; long-gone excluded
    assert audit["summary"]["current"] == 1 and audit["summary"]["former"] == 1
    assert audit["summary"]["overall"] == "RED"

    from app.db.models.scheduling import TenantVisit

    now = datetime.now(timezone.utc)
    db_session.add_all(
        [
            TenantVisit(
                organisation_id=org.id,
                tenant_id=resident.id,
                assigned_staff_user_id=users["worker"].id,
                scheduled_at=now - timedelta(days=10),
                completed_at=now - timedelta(days=10),
                purpose="Budgeting support",
                outcome="Set up a weekly budget",
                status="completed",
            ),
            TenantVisit(  # older than six months: not in the pack
                organisation_id=org.id,
                tenant_id=resident.id,
                assigned_staff_user_id=users["worker"].id,
                scheduled_at=now - timedelta(days=400),
                completed_at=now - timedelta(days=400),
                purpose="Old session",
                status="completed",
            ),
        ]
    )
    db_session.flush()

    pack = rf.audit_pack(db_session, admin, prop.id)
    jordan = pack["residents"][0]
    assert [r["form_code"] for r in jordan["records"]] == ["WR-3"]
    assert jordan["records"][0]["fields"]
    linked = {section["code"]: section["entries"] for section in jordan["linked"]}
    assert list(linked) == ["WR-11", "WR-12", "WR-13", "WR-14", "WR-15"]
    assert [e["title"] for e in linked["WR-13"]] == ["Budgeting support"]
    assert {"label": "Outcome", "value": "Set up a weekly budget"} in linked["WR-13"][0]["fields"]

    mine = rf.caseload_residents(db_session, worker)
    assert [r["name"] for r in mine] == ["Jordan Example"]
    assert rf.caseload_residents(db_session, stranger) == []
    with pytest.raises(HTTPException):
        rf.caseload_residents(db_session, admin)

    props = rf.list_audit_properties(db_session, admin)
    assert any(p["name"] == "16 Moor Lane" for p in props)


@pytest.mark.postgres
def test_resident_scans_hidden_from_generic_files(db_session, unique_suffix: str, tmp_path, monkeypatch) -> None:
    from app.db.models import Organisation, Tenant, User
    from app.resident_files import service as rf
    from app.resident_files.schemas import ResidentRecordCreate
    from app.storage import service as file_service
    from app.tenancy.session_rls import apply_organisation_rls, apply_platform_rls_bypass

    apply_platform_rls_bypass(db_session)
    org = Organisation(name="Scan Org", slug=f"scan-{unique_suffix}")
    admin_user = User(
        email=f"scan-{unique_suffix}@example.com",
        display_name="A",
        external_subject=f"auth0|{uuid.uuid4()}",
    )
    db_session.add_all([org, admin_user])
    db_session.flush()
    resident = Tenant(organisation_id=org.id, preferred_name="Robin", status=RecordStatus.ACTIVE)
    db_session.add(resident)
    db_session.flush()
    apply_organisation_rls(db_session, org.id)
    admin = _ctx(HMoreRole.ORGANISATION_ADMIN, org.id, admin_user.id)

    record = rf.create_record(
        db_session, admin, resident.id, ResidentRecordCreate(form_code="WR-2", record_date=date.today())
    )
    pdf = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
    updated = rf.upload_scan(
        db_session,
        admin,
        resident.id,
        uuid.UUID(record["id"]),
        filename="licence.pdf",
        content_type="application/pdf",
        data=pdf,
    )
    file_id = uuid.UUID(updated["scan"]["id"])

    items, _ = file_service.list_files(db_session, admin, page=1, page_size=100)
    assert str(file_id) not in {i["id"] for i in items}
    with pytest.raises(HTTPException) as exc:
        file_service.download_file(db_session, admin, file_id)
    assert exc.value.status_code == 404

    meta, data = rf.download_scan(db_session, admin, resident.id, uuid.UUID(record["id"]))
    assert data == pdf and meta.id == file_id

    # Audit scans ZIP: one folder per resident, the scan named after its form.
    import io
    import zipfile

    from app.db.models import Property

    prop = Property(
        organisation_id=org.id,
        name="16 Moor Lane",
        address_line1="16 Moor Lane",
        city="Leeds",
        postcode="LS1 1AA",
        status=RecordStatus.ACTIVE,
    )
    db_session.add(prop)
    db_session.flush()
    resident.assigned_property_id = prop.id
    db_session.flush()
    zip_name, blob, count = rf.audit_scans_zip(db_session, admin, prop.id)
    assert count == 1 and zip_name.endswith(".zip")
    with zipfile.ZipFile(io.BytesIO(blob)) as zf:
        names = zf.namelist()
        assert "00 Index.txt" in names
        scan_name = next(n for n in names if n.endswith(".pdf"))
        assert scan_name.startswith("01 Robin/WR-2 Excluded Licence Agreement - ")
        assert zf.read(scan_name) == pdf
    worker_ctx = _ctx(HMoreRole.SUPPORT_WORKER, org.id, admin_user.id)
    with pytest.raises(HTTPException):
        rf.audit_scans_zip(db_session, worker_ctx, prop.id)

    cleared = rf.delete_scan(db_session, admin, resident.id, uuid.UUID(record["id"]))
    assert cleared["scan"] is None
