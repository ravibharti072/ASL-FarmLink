"""Run forward-compatible Alembic migrations before activating a new release."""

import os
import subprocess
import sys
from pathlib import Path


def _load_env_file(env_path: Path) -> dict[str, str]:
    """Parse KEY=VALUE env file without shell expansion."""
    env = os.environ.copy()
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key:
            env[key] = val
    return env


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python run_migrations.py <release_backend_dir> [env_file]", file=sys.stderr)
        return 2

    backend_dir = Path(sys.argv[1]).resolve()
    venv_python = backend_dir / ".venv" / "bin" / "python"
    if not venv_python.exists():
        print(f"Missing virtualenv python at {venv_python}", file=sys.stderr)
        return 1

    env = _load_env_file(Path(sys.argv[2])) if len(sys.argv) >= 3 else os.environ.copy()

    result = subprocess.run(
        [str(venv_python), "-m", "alembic", "upgrade", "head"],
        cwd=str(backend_dir),
        env=env,
        check=False,
    )
    if result.returncode != 0:
        print("Alembic migration failed; aborting release activation.", file=sys.stderr)
        return result.returncode

    sync = subprocess.run(
        [str(venv_python), "-m", "app.cli", "sync-rbac"],
        cwd=str(backend_dir),
        env=env,
        check=False,
    )
    if sync.returncode != 0:
        print("RBAC sync failed; aborting release activation.", file=sys.stderr)
        return sync.returncode

    print("Migrations and RBAC sync completed successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
