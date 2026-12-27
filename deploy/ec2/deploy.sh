#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="/opt/asl-farmlink"
RELEASES_DIR="${APP_ROOT}/releases"
CURRENT_LINK="${APP_ROOT}/current"
ENV_FILE="/etc/asl-farmlink/backend.env"
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
RELEASE_ID="$(date -u +%Y%m%dT%H%M%SZ)"
RELEASE_DIR="${RELEASES_DIR}/${RELEASE_ID}"
PREVIOUS_TARGET=""

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: Missing ${ENV_FILE}. Create it before deploying." >&2
  exit 1
fi

if [[ -L "${CURRENT_LINK}" ]]; then
  PREVIOUS_TARGET="$(readlink -f "${CURRENT_LINK}")"
fi

rollback() {
  echo "!! Deployment failed; rolling back" >&2
  if [[ -n "${PREVIOUS_TARGET}" && -d "${PREVIOUS_TARGET}" ]]; then
    ln -sfn "${PREVIOUS_TARGET}" "${CURRENT_LINK}"
    sudo systemctl restart asl-farmlink-backend asl-farmlink-frontend || true
  fi
}
trap rollback ERR

echo "==> Staging release ${RELEASE_ID} under ${RELEASE_DIR}"
mkdir -p "${RELEASE_DIR}" /var/log/asl-farmlink
cp -a "${SOURCE_DIR}/backend" "${RELEASE_DIR}/backend"
cp -a "${SOURCE_DIR}/frontend" "${RELEASE_DIR}/frontend"
cp -a "${SOURCE_DIR}/deploy" "${RELEASE_DIR}/deploy"
rm -f "${RELEASE_DIR}/backend/.env"* "${RELEASE_DIR}/frontend/.env"*
chmod 750 "${RELEASE_DIR}"

echo "==> Installing backend dependencies"
rm -rf "${RELEASE_DIR}/backend/.venv"
python3.12 -m venv "${RELEASE_DIR}/backend/.venv"
"${RELEASE_DIR}/backend/.venv/bin/pip" install --upgrade pip
"${RELEASE_DIR}/backend/.venv/bin/pip" install -r "${RELEASE_DIR}/backend/requirements.txt"
"${RELEASE_DIR}/backend/.venv/bin/pip" check

echo "==> Building frontend production bundle"
(
  cd "${RELEASE_DIR}/frontend"
  npm ci
  npm run build
)

echo "==> Setting service ownership"
sudo chown -R asl-farmlink:asl-farmlink "${RELEASE_DIR}" /var/log/asl-farmlink

echo "==> Running pre-activation migrations & RBAC sync"
sudo -u asl-farmlink "${RELEASE_DIR}/backend/.venv/bin/python" \
  "${RELEASE_DIR}/deploy/ec2/run_migrations.py" "${RELEASE_DIR}/backend" "${ENV_FILE}"

echo "==> Activating release ${RELEASE_ID}"
ln -sfn "${RELEASE_DIR}" "${CURRENT_LINK}"
sudo cp "${CURRENT_LINK}/deploy/ec2/asl-farmlink-backend.service" /etc/systemd/system/
sudo cp "${CURRENT_LINK}/deploy/ec2/asl-farmlink-frontend.service" /etc/systemd/system/
if [[ -f /etc/nginx/sites-available/asl-farmlink ]] && grep -qE "listen\s+443\s+ssl" /etc/nginx/sites-available/asl-farmlink; then
  echo "==> Preserving existing TLS Nginx config at /etc/nginx/sites-available/asl-farmlink"
else
  sudo cp "${CURRENT_LINK}/deploy/ec2/nginx-asl-farmlink.conf" /etc/nginx/sites-available/asl-farmlink
fi
sudo ln -sfn /etc/nginx/sites-available/asl-farmlink /etc/nginx/sites-enabled/asl-farmlink
sudo rm -f /etc/nginx/sites-enabled/default
if ! grep -qE "listen\s+443\s+ssl" /etc/nginx/sites-available/asl-farmlink; then
  echo "WARNING: Nginx is listening on HTTP port 80 only. Ensure TLS is terminated upstream (ALB/Cloudflare) or enable nginx-asl-farmlink-tls.conf.example, because COOKIE_SECURE=true blocks auth cookies over plain HTTP." >&2
fi
sudo nginx -t
sudo systemctl daemon-reload
sudo systemctl enable asl-farmlink-backend asl-farmlink-frontend
sudo systemctl restart asl-farmlink-backend
sudo systemctl restart asl-farmlink-frontend
sudo systemctl reload nginx

echo "==> Verifying backend health"
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:8000/api/v1/ready >/dev/null; then
    echo "Release ${RELEASE_ID} is live and healthy."
    trap - ERR
    exit 0
  fi
  sleep 1
done

echo "ERROR: Readiness check failed after activation." >&2
exit 1
