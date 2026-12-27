"""API endpoints for Employee master records (partner, staff, driver)."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.employee import (
    EmployeeCreateRequest,
    EmployeeLinkUserRequest,
    EmployeeResponse,
    EmployeeSummaryResponse,
    EmployeeUpdateRequest,
    UnlinkedUserOption,
)
from app.services.authorization_service import AuthenticatedActor
from app.services.employee_service import EmployeeService

router = APIRouter(prefix="/employees", tags=["Employees"])


@router.get("/summary", response_model=EmployeeSummaryResponse)
def get_employee_summary(
    _: AuthenticatedActor = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db_session),
) -> EmployeeSummaryResponse:
    return EmployeeService(db).get_summary()


@router.get("/unlinked-users", response_model=list[UnlinkedUserOption])
def list_unlinked_internal_users(
    _: AuthenticatedActor = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db_session),
) -> list[UnlinkedUserOption]:
    return EmployeeService(db).list_unlinked_users()


@router.get("", response_model=list[EmployeeResponse])
def list_employees(
    employee_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    unlinked_only: bool = Query(default=False),
    _: AuthenticatedActor = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db_session),
) -> list[EmployeeResponse]:
    return EmployeeService(db).list_employees(
        employee_type=employee_type,
        status_filter=status_filter,
        unlinked_only=unlinked_only,
    )


@router.post("", response_model=EmployeeResponse, status_code=status.HTTP_201_CREATED)
def create_employee(
    payload: EmployeeCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("users.create")),
    db: Session = Depends(get_db_session),
) -> EmployeeResponse:
    return EmployeeService(db).create_employee(payload, actor)


@router.patch("/{employee_id}", response_model=EmployeeResponse)
def update_employee(
    employee_id: UUID,
    payload: EmployeeUpdateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("users.create")),
    db: Session = Depends(get_db_session),
) -> EmployeeResponse:
    return EmployeeService(db).update_employee(employee_id, payload, actor)


@router.post("/{employee_id}/link-user", response_model=EmployeeResponse)
def link_existing_user_to_employee(
    employee_id: UUID,
    payload: EmployeeLinkUserRequest,
    actor: AuthenticatedActor = Depends(require_permissions("users.create")),
    db: Session = Depends(get_db_session),
) -> EmployeeResponse:
    return EmployeeService(db).link_existing_user(employee_id, payload, actor)


@router.delete("/{employee_id}")
def delete_employee(
    employee_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("users.create")),
    db: Session = Depends(get_db_session),
) -> dict[str, str]:
    return EmployeeService(db).delete_employee(employee_id, actor)
