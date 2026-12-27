"""Repository layer for Employee master records."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.employee import Employee
from app.models.identity import AccountCategory, User
from app.utils.codes import next_prefixed_code


class EmployeeRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def next_employee_code(self) -> str:
        return next_prefixed_code(
            self.db,
            seq_name="seq_employee_code",
            prefix="EMP",
            model_cls=Employee,
            column_name="employee_code",
        )

    def create(self, employee: Employee) -> Employee:
        self.db.add(employee)
        self.db.flush()
        return employee

    def get_by_id(self, employee_id: UUID, *, for_update: bool = False) -> Employee | None:
        stmt = select(Employee).where(
            Employee.id == employee_id,
            Employee.deleted_at.is_(None),
        )
        if for_update:
            stmt = stmt.with_for_update()
        return self.db.scalar(stmt)

    def get_by_mobile(self, mobile_number: str) -> Employee | None:
        return self.db.scalar(
            select(Employee).where(
                Employee.mobile_number == mobile_number,
                Employee.deleted_at.is_(None),
            )
        )

    def get_by_linked_user_id(self, user_id: UUID) -> Employee | None:
        return self.db.scalar(
            select(Employee).where(
                Employee.linked_user_id == user_id,
                Employee.deleted_at.is_(None),
            )
        )

    def list_employees(
        self,
        *,
        employee_type: str | None = None,
        status: str | None = None,
        unlinked_only: bool = False,
    ) -> list[Employee]:
        stmt = (
            select(Employee)
            .where(Employee.deleted_at.is_(None))
            .order_by(Employee.employee_code.asc())
        )
        if employee_type:
            stmt = stmt.where(Employee.employee_type == employee_type)
        if status:
            stmt = stmt.where(Employee.status == status)
        if unlinked_only:
            stmt = stmt.where(Employee.linked_user_id.is_(None))
        return list(self.db.scalars(stmt).all())

    def get_users_by_ids(self, user_ids: set[UUID]) -> dict[UUID, User]:
        if not user_ids:
            return {}
        users = self.db.scalars(select(User).where(User.id.in_(user_ids))).all()
        return {u.id: u for u in users}

    def list_unlinked_internal_users(self) -> list[User]:
        linked_ids = {
            uid
            for uid in self.db.scalars(
                select(Employee.linked_user_id).where(
                    Employee.linked_user_id.is_not(None),
                    Employee.deleted_at.is_(None),
                )
            ).all()
            if uid is not None
        }
        stmt = (
            select(User)
            .where(
                User.account_category.in_(
                    [
                        AccountCategory.PLATFORM_ADMIN.value,
                        AccountCategory.INTERNAL_STAFF.value,
                        AccountCategory.DRIVER.value,
                    ]
                ),
            )
            .order_by(User.full_name.asc())
        )
        if linked_ids:
            stmt = stmt.where(User.id.not_in(linked_ids))
        return list(self.db.scalars(stmt).all())
