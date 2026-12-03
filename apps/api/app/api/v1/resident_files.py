"""Supported accommodation resident files and support audit API."""

from __future__ import annotations

import uuid
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.resident_files import service as rf_service
from app.resident_files.schemas import (
    ResidentDetailsUpdate,
    ResidentRecordCreate,
    ResidentRecordUpdate,
)
from app.tenancy.context import OrganisationContext
from app.tenancy.deps import get_organisation_context

router = APIRouter(tags=["resident-files"])


@router.get("/resident-files/forms")
def list_forms(
    org: OrganisationContext = Depends(get_organisation_context),
) -> dict[str, Any]:
    return {"items": rf_service.list_forms()}


@router.get("/tenants/{tenant_id}/resident-file")
def get_resident_file(
    tenant_id: uuid.UUID,
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    return rf_service.get_resident_file(session, org, tenant_id)


@router.patch("/tenants/{tenant_id}/resident-file/details")
def update_details(
    tenant_id: uuid.UUID,
    body: ResidentDetailsUpdate,
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    return rf_service.update_details(session, org, tenant_id, body)


@router.post("/tenants/{tenant_id}/resident-file/records", status_code=201)
def create_record(
    tenant_id: uuid.UUID,
    body: ResidentRecordCreate,
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    return rf_service.create_record(session, org, tenant_id, body)


@router.patch("/tenants/{tenant_id}/resident-file/records/{record_id}")
def update_record(
    tenant_id: uuid.UUID,
    record_id: uuid.UUID,
    body: ResidentRecordUpdate,
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    return rf_service.update_record(session, org, tenant_id, record_id, body)


@router.delete("/tenants/{tenant_id}/resident-file/records/{record_id}", status_code=204)
def delete_record(
    tenant_id: uuid.UUID,
    record_id: uuid.UUID,
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> Response:
    rf_service.delete_record(session, org, tenant_id, record_id)
    return Response(status_code=204)


@router.post("/tenants/{tenant_id}/resident-file/records/{record_id}/scan")
async def upload_scan(
    tenant_id: uuid.UUID,
    record_id: uuid.UUID,
    upload: UploadFile = File(...),
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    data = await upload.read()
    return rf_service.upload_scan(
        session,
        org,
        tenant_id,
        record_id,
        filename=upload.filename,
        content_type=upload.content_type,
        data=data,
    )


@router.get("/tenants/{tenant_id}/resident-file/records/{record_id}/scan")
def download_scan(
    tenant_id: uuid.UUID,
    record_id: uuid.UUID,
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> Response:
    meta, data = rf_service.download_scan(session, org, tenant_id, record_id)
    return Response(
        content=data,
        media_type=meta.content_type,
        headers={
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(meta.original_filename)}",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.delete("/tenants/{tenant_id}/resident-file/records/{record_id}/scan")
def delete_scan(
    tenant_id: uuid.UUID,
    record_id: uuid.UUID,
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    return rf_service.delete_scan(session, org, tenant_id, record_id)


@router.get("/support-audit/properties")
def list_audit_properties(
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    return {"items": rf_service.list_audit_properties(session, org)}


@router.get("/support-audit/my-residents")
def caseload_residents(
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    return {"items": rf_service.caseload_residents(session, org)}


@router.get("/support-audit/properties/{property_id}")
def property_audit(
    property_id: uuid.UUID,
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    return rf_service.property_audit(session, org, property_id)


@router.get("/support-audit/properties/{property_id}/scans")
def audit_scans(
    property_id: uuid.UUID,
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> Response:
    filename, data, count = rf_service.audit_scans_zip(session, org, property_id)
    return Response(
        content=data,
        media_type="application/zip",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}",
            "X-Scan-Count": str(count),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/support-audit/properties/{property_id}/pack")
def audit_pack(
    property_id: uuid.UUID,
    tenant_id: list[uuid.UUID] | None = Query(None),
    org: OrganisationContext = Depends(get_organisation_context),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    return rf_service.audit_pack(session, org, property_id, tenant_ids=tenant_id)
