"""Supported accommodation resident file records and tenant placement fields.

Revision ID: 20261203_6100_wr
Revises: 20261124_6000_p12
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20261203_6100_wr"
down_revision: Union[str, None] = "20261124_6000_p12"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "resident_file_records"


def upgrade() -> None:
    op.add_column("tenants", sa.Column("move_in_date", sa.Date(), nullable=True))
    op.add_column("tenants", sa.Column("move_out_date", sa.Date(), nullable=True))
    op.add_column("tenants", sa.Column("referral_agency", sa.String(255), nullable=True))

    op.create_table(
        TABLE,
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("organisation_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("form_code", sa.String(32), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="draft"),
        sa.Column("record_date", sa.Date(), nullable=False),
        sa.Column("review_date", sa.Date(), nullable=True),
        sa.Column("answers_json", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("scan_file_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("author_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["organisation_id"], ["organisations.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scan_file_id"], ["file_metadata.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["author_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.CheckConstraint("status IN ('draft', 'completed')", name="ck_resident_file_records_status"),
    )
    op.create_index("ix_resident_file_records_organisation_id", TABLE, ["organisation_id"])
    op.create_index("ix_resident_file_records_tenant_id", TABLE, ["tenant_id"])
    op.create_index("ix_resident_file_records_tenant_form", TABLE, ["tenant_id", "form_code"])

    op.execute(sa.text(f"ALTER TABLE {TABLE} ENABLE ROW LEVEL SECURITY"))
    op.execute(sa.text(f"ALTER TABLE {TABLE} FORCE ROW LEVEL SECURITY"))
    op.execute(
        sa.text(
            f"""
            CREATE POLICY hmore_org_isolation ON {TABLE}
              FOR ALL
              USING (
                current_setting('app.rls_bypass', true) = 'on'
                OR organisation_id::text = NULLIF(current_setting('app.organisation_id', true), '')
              )
              WITH CHECK (
                current_setting('app.rls_bypass', true) = 'on'
                OR organisation_id::text = NULLIF(current_setting('app.organisation_id', true), '')
              );
            """
        )
    )


def downgrade() -> None:
    op.execute(sa.text(f"DROP POLICY IF EXISTS hmore_org_isolation ON {TABLE}"))
    op.drop_index("ix_resident_file_records_tenant_form", table_name=TABLE)
    op.drop_index("ix_resident_file_records_tenant_id", table_name=TABLE)
    op.drop_index("ix_resident_file_records_organisation_id", table_name=TABLE)
    op.drop_table(TABLE)
    op.drop_column("tenants", "referral_agency")
    op.drop_column("tenants", "move_out_date")
    op.drop_column("tenants", "move_in_date")
