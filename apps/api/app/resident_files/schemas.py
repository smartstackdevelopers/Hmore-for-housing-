from __future__ import annotations

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ResidentRecordCreate(_Strict):
    form_code: str = Field(min_length=1, max_length=32)
    status: Literal["draft", "completed"] = "draft"
    record_date: date
    review_date: date | None = None
    answers: dict[str, Any] = Field(default_factory=dict)


class ResidentRecordUpdate(_Strict):
    status: Literal["draft", "completed"] | None = None
    record_date: date | None = None
    review_date: date | None = None
    answers: dict[str, Any] | None = None


class ResidentDetailsUpdate(_Strict):
    phone: str | None = Field(default=None, max_length=50)
    referral_agency: str | None = Field(default=None, max_length=255)
    move_in_date: date | None = None
    move_out_date: date | None = None
