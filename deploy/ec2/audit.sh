#!/usr/bin/env bash
set -euo pipefail

CURRENT_BACKEND="/opt/asl-farmlink/current/backend"
echo "=== ASL FarmLink EC2 Security Audit ($(date -u +%Y-%m-%dT%H:%M:%SZ)) ==="
"${CURRENT_BACKEND}/.venv/bin/python" --version
"${CURRENT_BACKEND}/.venv/bin/pip" check
if "${CURRENT_BACKEND}/.venv/bin/pip" show pip-audit >/dev/null 2>&1; then
  "${CURRENT_BACKEND}/.venv/bin/pip-audit" -r "${CURRENT_BACKEND}/requirements.txt"
else
  echo "pip-audit not installed in production venv; run it in CI or staging."
fi
sudo systemctl status asl-farmlink-backend asl-farmlink-frontend nginx --no-pager -l
