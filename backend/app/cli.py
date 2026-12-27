"""Controlled CLI commands for Super Admin bootstrap and RBAC sync."""

import argparse
import getpass
import sys

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import transaction_scope
from app.core.permissions import sync_rbac_registry
from app.core.security import (
    UserRole,
    hash_password,
    normalize_email,
    normalize_mobile,
    validate_password_strength,
)
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import ScopeType
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from app.repositories.user_repo import UserRepository
from app.services.audit_service import AuditService


def bootstrap_super_admin(
    db: Session,
    *,
    full_name: str,
    email: str,
    mobile_number: str | None,
    password: str,
) -> User:
    """Create the initial Super Admin account if none exists yet."""
    settings = get_settings()
    sync_rbac_registry(db)

    user_repo = UserRepository(db)
    if user_repo.has_any_super_admin():
        raise RuntimeError("A Super Admin account already exists. Aborting bootstrap.")

    violations = validate_password_strength(password, settings=settings)
    if violations:
        raise ValueError(" ".join(violations))

    norm_email = normalize_email(email)
    if not norm_email:
        raise ValueError("A valid email address is required for Super Admin.")
    norm_mobile = normalize_mobile(mobile_number)

    user = User(
        full_name=full_name.strip(),
        email=norm_email,
        mobile_number=norm_mobile,
        account_category=AccountCategory.PLATFORM_ADMIN.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        mobile_verified=bool(norm_mobile),
        is_mfa_enforced=True,
        password_hash=hash_password(password),
    )
    user_repo.create(user, UserProfile(designation="Platform Super Admin"))

    role_repo = RoleRepository(db)
    super_role = role_repo.get_by_slug(UserRole.SUPER_ADMIN.value)
    if super_role is None:
        raise RuntimeError("Super Admin role missing from RBAC registry.")
    role_repo.replace_user_roles(user.id, [super_role.id], assigned_by=None)
    ScopeRepository(db).replace_user_scopes(
        user.id, [(ScopeType.COMPANY.value, "*")], created_by=None
    )

    AuditService(db).log_action(
        actor_id=None,
        target_entity_type="user",
        target_entity_id=user.id,
        action="super_admin.bootstrapped",
        details={"email": norm_email},
    )
    return user


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("sync-rbac", help="Sync permission registry and default system roles.")

    bs = sub.add_parser("bootstrap-super-admin", help="Create initial Super Admin interactively.")
    bs.add_argument("--name", required=True)
    bs.add_argument("--email", required=True)
    bs.add_argument("--mobile", default=None)

    args = parser.parse_args()
    with transaction_scope() as db:
        if args.command == "sync-rbac":
            sync_rbac_registry(db)
            print("RBAC registry synced successfully.")
        elif args.command == "bootstrap-super-admin":
            pw = getpass.getpass("Enter strong Super Admin password: ")
            confirm = getpass.getpass("Confirm password: ")
            if pw != confirm:
                print("Passwords do not match.", file=sys.stderr)
                sys.exit(1)
            user = bootstrap_super_admin(
                db,
                full_name=args.name,
                email=args.email,
                mobile_number=args.mobile,
                password=pw,
            )
            print(
                f"Super Admin created: {user.email} (id={user.id}). "
                "MFA enrollment required on first login."
            )


if __name__ == "__main__":
    main()
