"""Who may see and change a resident file.

The file holds WR-10 (staff eyes only) and other sensitive records, so tenants
and landlords never see it. Support workers see only their own caseload.
"""

from __future__ import annotations

import uuid

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.db.models.enums import HMoreRole
from app.db.models.property import Property
from app.db.models.tenant import Tenant
from app.support_plans.access import assert_tenant_scope_for_manage
from app.tenancy.context import OrganisationContext
from app.tenancy.isolation import assert_same_organisation

STAFF_ROLES = {HMoreRole.SUPER_ADMIN, HMoreRole.ORGANISATION_ADMIN, HMoreRole.SUPPORT_WORKER}
AUDIT_ROLES = {HMoreRole.SUPER_ADMIN, HMoreRole.ORGANISATION_ADMIN}


def assert_resident_file_access(session: Session, ctx: OrganisationContext, tenant_id: uuid.UUID) -> Tenant:
    """Read and write: org admin, super admin, or the resident's assigned support worker."""
    if ctx.role not in STAFF_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return assert_tenant_scope_for_manage(session, ctx, tenant_id)


def require_audit_access(ctx: OrganisationContext) -> None:
    """Property-wide audit view and audit pack: managers only."""
    if ctx.role not in AUDIT_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")


def get_property_or_404(session: Session, ctx: OrganisationContext, property_id: uuid.UUID) -> Property:
    prop = session.get(Property, property_id)
    if prop is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found")
    assert_same_organisation(ctx, prop.organisation_id)
    return prop
