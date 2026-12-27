# Native AWS EC2 Deployment (No Docker)

ASL FarmLink deploys natively on AWS EC2 (Ubuntu 22.04/24.04 or Amazon Linux 2023) with Python 3.12, Node.js 22, Nginx, and systemd — matching ASL-Eats.

## 1. Secrets Outside Version Control
Create `/etc/asl-farmlink/backend.env` (`chmod 600`, owned by `asl-farmlink:asl-farmlink`):
- `APP_ENV=production`
- `APP_DEBUG=false`
- `LOG_FORMAT=json`
- `DATABASE_URL=postgresql+psycopg://<user>:<password>@<rds-host>:5432/asl_farmlink`
- `SECRET_KEY=<random-64-char-secret>`
- `MFA_ENCRYPTION_KEY=<base64-fernet-key>`
- `ALLOWED_ORIGINS=https://farmlink.yourdomain.com`
- `ALLOWED_HOSTS=farmlink.yourdomain.com,127.0.0.1,localhost`
- `COOKIE_SECURE=true`
- `REDIS_ENABLED=false` (set `true` only if you provision Redis / ElastiCache)

## 2. Deploy
```bash
sudo bash deploy/ec2/deploy.sh
```
This stages an isolated release under `/opt/asl-farmlink/releases/<timestamp>`, installs backend deps, builds the Next.js production bundle (`npm run build`), runs Alembic migrations and `python -m app.cli sync-rbac`, atomically updates `/opt/asl-farmlink/current`, restarts systemd services, reloads Nginx, and verifies `/api/v1/ready`.

## 3. Initial Super Admin (One-Time)
```bash
cd /opt/asl-farmlink/current/backend
set -a; source /etc/asl-farmlink/backend.env; set +a
.venv/bin/python -m app.cli bootstrap-super-admin --name "Admin" --email "admin@yourdomain.com"
```

## 4. TLS (HTTPS) — Required Before Go-Live
Production enforces `COOKIE_SECURE=true`. Browsers **will refuse to send auth cookies over plain HTTP**, so TLS termination is mandatory before opening traffic:
- **Direct EC2 (Certbot):** Run `sudo certbot certonly --nginx -d farmlink.yourdomain.com`, install `deploy/ec2/nginx-asl-farmlink-tls.conf.example` as `/etc/nginx/sites-available/asl-farmlink` (replacing `farmlink.yourdomain.com`), and reload Nginx (`sudo nginx -t && sudo systemctl reload nginx`).
- **Behind AWS ALB / Cloudflare:** Terminate TLS at the ALB/Cloudflare listener, ensure it forwards `X-Forwarded-Proto: https`, and uncomment the HTTP→HTTPS redirect and HSTS header in `deploy/ec2/nginx-asl-farmlink.conf`.
- Note: `deploy/ec2/deploy.sh` checks `/etc/nginx/sites-available/asl-farmlink` and warns if no TLS listener is present while `APP_ENV=production`.

## 5. Notifications (Email/SMS) & Document Storage
Add to `/etc/asl-farmlink/backend.env` before enabling self-service password resets, OTP login, or user invites:
- `PUBLIC_APP_URL=https://farmlink.yourdomain.com`
- `NOTIFICATIONS_ENABLED=true`
- **SMTP Email:** `SMTP_ENABLED=true`, `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_USE_TLS=true`
- **SMS / OTP:** `OTP_PROVIDER=sms`, `SMS_PROVIDER=msg91` (with `SMS_API_KEY`, `SMS_SENDER_ID`, `SMS_DLT_TEMPLATE_ID`) or `SMS_PROVIDER=twilio` (with `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`)
- **POD Photos & KYC Uploads:**
  - Single-EC2 local disk: `STORAGE_BACKEND=local`, `UPLOAD_DIR=/var/lib/asl-farmlink/uploads`, `UPLOAD_MAX_BYTES=5242880`
    ```bash
    sudo mkdir -p /var/lib/asl-farmlink/uploads
    sudo chown -R asl-farmlink:asl-farmlink /var/lib/asl-farmlink/uploads
    sudo chmod 700 /var/lib/asl-farmlink/uploads
    ```
  - Multi-EC2 / S3: install `boto3` and set `STORAGE_BACKEND=s3`, `S3_BUCKET`, `S3_REGION=ap-south-1`, `S3_PREFIX=farmlink`.

## 6. Backups & Monitoring
- Schedule nightly encrypted `pg_dump` backups to S3 (plus `/var/lib/asl-farmlink/uploads` if using local storage) and periodically test restores with `deploy/ec2/backup_and_restore_verify.sh`.
- Point uptime checks at `https://farmlink.yourdomain.com/api/v1/ready` and alert on non-200 responses.
- Confirm systemd services auto-restart (`systemctl status asl-farmlink-backend asl-farmlink-frontend nginx`).

## 7. Pre-Launch Checklist
- [ ] Run `alembic upgrade head` (head: `0024_claims_and_credit_notes`) and verify against live PostgreSQL/RDS
- [ ] Verify HTTPS/TLS + `COOKIE_SECURE=true` login flow in browser
- [ ] Bootstrap Super Admin and enable mandatory TOTP MFA
- [ ] Configure `order_cutoff_time`, `minimum_order_value`, `default_packing_mode`, and GST/HSN codes in `/admin/settings` & `/admin/products`
- [ ] Replace legal contact placeholders (registered office city, CIN/GSTIN, grievance email) in `/terms`, `/privacy`, `/refund-policy`
- [ ] Send one test email/SMS/WhatsApp message and one test POD photo upload + GST invoice PDF download
