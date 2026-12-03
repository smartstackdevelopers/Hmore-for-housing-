"""Registered-provider support pack forms (Windrush Alliance UK WR-1 ... WR-22).

Field lists are a working draft until the official pack wording is confirmed.
Fields use the F2.13 custom form field types so answers are validated by
``app.org_workflows.form_schema``. Changing fields needs no migration.

Forms marked ``linked`` are not stored as resident file records: the audit reads
them from the existing HMore modules named in ``source``.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

AuditRule = Literal["always", "referral", "review", "sessions", "if_any", "on_exit", "pack"]

RISK_LEVELS = ["Low", "Medium", "High"]


@dataclass(frozen=True)
class FormDef:
    code: str
    title: str
    audit: AuditRule
    fields: list[dict[str, Any]] = field(default_factory=list)
    staff_only: bool = False
    has_review_date: bool = False
    repeatable: bool = False
    #: Existing HMore module that holds this form (no resident file record).
    source: str | None = None

    @property
    def linked(self) -> bool:
        return self.source is not None

    def schema(self) -> dict[str, Any]:
        return {"fields": [{**f, "order": i} for i, f in enumerate(self.fields)]}

    def public(self) -> dict[str, Any]:
        return {
            "code": self.code,
            "title": self.title,
            "audit": self.audit,
            "staff_only": self.staff_only,
            "has_review_date": self.has_review_date,
            "repeatable": self.repeatable,
            "source": self.source,
            "fields": self.schema()["fields"],
        }


def _f(key: str, label: str, ftype: str, required: bool = False, options: list[str] | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {"key": key, "label": label, "type": ftype, "required": required}
    if options:
        out["options"] = options
    return out


SIGN_OFF = [
    _f("resident_signed", "Signed by resident", "yes_no", True),
    _f("staff_name", "Completed by (staff name)", "short_text", True),
]
STAFF = [_f("staff_name", "Completed by (staff name)", "short_text", True)]

FORMS: list[FormDef] = [
    FormDef(
        "REFERRAL",
        "Referral form (external agency)",
        "referral",
        [
            _f("agency", "Referring agency", "short_text", True),
            _f("referrer_name", "Referrer name", "short_text", True),
            _f("referrer_contact", "Referrer phone or email", "short_text"),
            _f("reason", "Reason for referral", "long_text", True),
        ],
    ),
    FormDef(
        "WR-1",
        "Initial Needs Assessment",
        "always",
        [
            _f("date_of_birth", "Date of birth", "date"),
            _f("ni_number", "National Insurance number", "short_text"),
            _f("housing_history", "Previous address and housing history", "long_text"),
            _f("physical_health", "Physical health needs", "long_text"),
            _f("mental_health", "Mental health needs", "long_text"),
            _f("substance_misuse", "Substance or alcohol misuse", "long_text"),
            _f("offending_history", "Offending history", "long_text"),
            _f("income", "Income and benefits", "long_text"),
            _f("support_needs", "Support needs identified", "long_text", True),
            _f("gp_details", "GP details", "short_text"),
            _f("next_of_kin", "Next of kin or emergency contact", "short_text"),
            *SIGN_OFF,
        ],
    ),
    FormDef(
        "WR-2",
        "Excluded Licence Agreement",
        "always",
        [
            _f("licence_start", "Licence start date", "date", True),
            _f("weekly_charge", "Weekly rent and service charge (GBP)", "short_text", True),
            _f("room", "Room", "short_text"),
            *SIGN_OFF,
        ],
    ),
    FormDef(
        "WR-3",
        "Fire Safety Induction Checklist",
        "always",
        [
            _f("escape_routes", "Escape routes shown", "yes_no", True),
            _f("assembly_point", "Assembly point shown", "yes_no", True),
            _f("alarms_explained", "Fire alarms and detectors explained", "yes_no", True),
            _f("fire_doors", "Fire doors explained (keep closed)", "yes_no", True),
            _f("no_smoking", "No smoking or candles rule explained", "yes_no", True),
            *SIGN_OFF,
        ],
    ),
    FormDef(
        "WR-4",
        "Housing Benefit Authorisation Form",
        "pack",
        [_f("local_authority", "Local authority", "short_text"), _f("claim_reference", "Claim reference", "short_text"), *SIGN_OFF],
    ),
    FormDef(
        "WR-5",
        "Missing Persons Form",
        "always",
        [
            _f("description", "Physical description", "long_text", True),
            _f("places_frequented", "Places likely to go", "long_text"),
            _f("contacts", "People to contact", "long_text"),
            _f("photo_on_file", "Photo on file", "yes_no"),
            *SIGN_OFF,
        ],
    ),
    FormDef("WR-6", "Nil Income Form", "pack", [_f("reason", "Reason for nil income", "long_text", True), *SIGN_OFF]),
    FormDef(
        "WR-7",
        "Your Weekly Service Charge",
        "pack",
        [_f("weekly_charge", "Weekly service charge (GBP)", "short_text", True), *SIGN_OFF],
    ),
    FormDef(
        "WR-9",
        "Your Risk Assessment",
        "always",
        [
            _f("risk_to_self", "Risk to self", "select", True, RISK_LEVELS),
            _f("risk_to_others", "Risk to others", "select", True, RISK_LEVELS),
            _f("risk_from_others", "Risk from others", "select", True, RISK_LEVELS),
            _f("triggers", "Triggers and warning signs", "long_text"),
            _f("actions", "Actions to reduce risk", "long_text", True),
            *SIGN_OFF,
        ],
        has_review_date=True,
    ),
    FormDef(
        "WR-10",
        "Risk Assessment (Staff Eyes Only)",
        "always",
        [
            _f("overall_risk", "Overall risk level", "select", True, RISK_LEVELS),
            _f("staff_safety", "Staff safety notes (lone working, visits)", "long_text", True),
            _f("agency_information", "Information from other agencies", "long_text"),
            *STAFF,
        ],
        staff_only=True,
        has_review_date=True,
    ),
    FormDef("WR-11", "Support Plan", "always", source="support_plans"),
    FormDef("WR-12", "Resident Review Form", "review", source="support_plan_reviews", repeatable=True),
    FormDef("WR-13", "Support Session Record", "sessions", source="tenant_visits", repeatable=True),
    FormDef("WR-14", "Support / Contact Log", "always", source="daily_logs", repeatable=True),
    FormDef("WR-15", "Incident Form", "if_any", source="incidents", repeatable=True),
    FormDef(
        "WR-16",
        "Missed Meeting Letter",
        "if_any",
        [_f("missed_date", "Date of missed meeting", "date", True), _f("new_date", "Rearranged date", "date"), *STAFF],
        repeatable=True,
    ),
    FormDef(
        "WR-17",
        "Warning Letter",
        "if_any",
        [_f("reason", "Reason for warning", "long_text", True), *STAFF],
        repeatable=True,
    ),
    FormDef(
        "WR-18",
        "Final Warning: Non-Engagement with Support",
        "if_any",
        [_f("reason", "Sessions missed and reason", "long_text", True), *STAFF],
        repeatable=True,
    ),
    FormDef(
        "WR-19",
        "Knowing Your Rights",
        "always",
        [_f("explained", "Rights and complaints procedure explained", "yes_no", True), *SIGN_OFF],
    ),
    FormDef(
        "WR-20",
        "Resident Exit Form",
        "on_exit",
        [
            _f("exit_date", "Date left", "date", True),
            _f(
                "reason",
                "Reason for leaving",
                "select",
                True,
                ["Planned move-on", "Evicted", "Abandoned", "Custody", "Hospital", "Other"],
            ),
            _f("forwarding_address", "Forwarding address", "long_text"),
            *STAFF,
        ],
    ),
    FormDef("WR-21", "List of Inventory", "pack", [_f("items", "Items and condition", "long_text", True), *SIGN_OFF]),
    FormDef(
        "WR-22",
        "ID Checklist",
        "pack",
        [
            _f("id_type", "ID seen", "select", True, ["Passport", "Driving licence", "Birth certificate", "BRP", "Other"]),
            _f("copy_on_file", "Copy taken and on file", "yes_no", True),
            *STAFF,
        ],
    ),
]

FORM_MAP: dict[str, FormDef] = {f.code: f for f in FORMS}

#: Months of support sessions the audit looks back over.
SESSION_LOOKBACK_MONTHS = 6
#: Residents who left within this many months are offered for the audit.
FORMER_RESIDENT_MONTHS = 6


def get_storable_form(code: str) -> FormDef | None:
    form = FORM_MAP.get(code)
    return form if form and not form.linked else None
