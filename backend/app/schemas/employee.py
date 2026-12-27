"""Pydantic schemas for the Employee master module (partner, staff, driver)."""

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.employee import EmployeeStatus, EmployeeType


class EmployeeCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    mobile_number: str = Field(min_length=8, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    employee_type: EmployeeType = EmployeeType.STAFF
    designation: str | None = Field(default=None, max_length=120)
    department: str | None = Field(default=None, max_length=120)
    joining_date: date | None = None
    notes: str | None = Field(default=None, max_length=500)


class EmployeeUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    mobile_number: str | None = Field(default=None, min_length=8, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    employee_type: EmployeeType | None = None
    designation: str | None = Field(default=None, max_length=120)
    department: str | None = Field(default=None, max_length=120)
    joining_date: date | None = None
    status: EmployeeStatus | None = None
    notes: str | None = Field(default=None, max_length=500)


class EmployeeLinkUserRequest(BaseModel):
    user_id: UUID


class UnlinkedUserOption(BaseModel):
    id: UUID
    full_name: str
    email: str | None
    mobile_number: str | None
    account_category: str
    status: str


class EmployeeResponse(BaseModel):
    id: UUID
    employee_code: str
    full_name: str
    mobile_number: str
    email: str | None
    employee_type: str
    designation: str | None
    department: str | None
    joining_date: date | None
    status: str
    notes: str | None
    linked_user_id: UUID | None
    linked_user_email: str | None
    linked_user_name: str | None
    linked_user_status: str | None
    created_at: datetime
    updated_at: datetime


class EmployeeSummaryResponse(BaseModel):
    total: int
    active: int
    partners: int
    staff: int
    drivers: int
    unlinked: int
