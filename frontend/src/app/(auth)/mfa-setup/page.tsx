"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";
import QRCode from "qrcode";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import {
  getPortalHomeForUser,
  sanitizeRedirectPath,
  useAuth,
} from "@/components/providers/auth-provider";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthShell } from "@/features/auth/auth-shell";
import { mfaCodeSchema } from "@/schemas/auth";
import { ApiClientError } from "@/services/api-client";
import { authService } from "@/services/auth.service";

type Values = z.infer<typeof mfaCodeSchema>;

function MFASetupInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, refetchMe } = useAuth();
  const [setupData, setSetupData] = React.useState<{
    secret: string;
    provisioning_uri: string;
  } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(mfaCodeSchema),
    defaultValues: { code: "" },
  });

  const [isStarting, setIsStarting] = React.useState(false);
  const [copiedSecret, setCopiedSecret] = React.useState(false);
  const qrCanvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    if (!setupData?.provisioning_uri || !qrCanvasRef.current) return;
    QRCode.toCanvas(qrCanvasRef.current, setupData.provisioning_uri, {
      width: 184,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" },
    }).catch(() => {
      setError("Could not render QR code. Please use the manual key below.");
    });
  }, [setupData]);

  const handleCopySecret = async () => {
    if (!setupData?.secret) return;
    try {
      await navigator.clipboard.writeText(setupData.secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      setError("Could not copy key automatically. Please select and copy it manually.");
    }
  };

  const handleStartSetup = async () => {
    setError(null);
    setIsStarting(true);
    try {
      const data = await authService.setupMfa();
      setSetupData(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to initialize MFA.");
    } finally {
      setIsStarting(false);
    }
  };

  const handleActivate = async (values: Values) => {
    setError(null);
    try {
      const res = await authService.activateMfa(values.code);
      await refetchMe();
      setRecoveryCodes(res.recovery_codes);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Invalid TOTP code.");
    }
  };

  if (recoveryCodes) {
    const safe = sanitizeRedirectPath(searchParams.get("redirect"));
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-secondary/40 bg-secondary/10 p-3 text-xs text-foreground">
          MFA is now active. Save these single-use recovery codes in a secure password
          manager. They will not be displayed again.
        </div>
        <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/40 p-3 font-mono text-xs">
          {recoveryCodes.map((c) => (
            <div key={c} className="text-center">
              {c}
            </div>
          ))}
        </div>
        <Button
          className="w-full"
          onClick={() =>
            router.push(safe ?? (user ? getPortalHomeForUser(user) : "/admin"))
          }
        >
          Continue to Portal
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      {!setupData ? (
        <Button onClick={handleStartSetup} disabled={isStarting} className="w-full">
          <KeyRound className="h-4 w-4" />
          {isStarting ? "Generating..." : "Generate TOTP Secret"}
        </Button>
      ) : (
        <form onSubmit={form.handleSubmit(handleActivate)} className="space-y-4" noValidate>
          <div className="space-y-3 rounded-lg border bg-muted/40 p-3.5 text-xs">
            <p className="text-center font-semibold text-foreground">
              Scan with Google Authenticator or Authy
            </p>
            <div className="flex justify-center">
              <div className="rounded-md border bg-background p-2 shadow-sm">
                <canvas
                  ref={qrCanvasRef}
                  aria-label="Two-factor authentication QR code"
                  className="block h-[184px] w-[184px]"
                />
              </div>
            </div>
            <div className="space-y-1 border-t pt-2.5">
              <p className="text-[11px] text-muted-foreground">
                Can&apos;t scan? Enter this key manually:
              </p>
              <div className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5">
                <code className="min-w-0 flex-1 break-all font-mono text-[11px] text-primary">
                  {setupData.secret}
                </code>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0 px-2 text-xs"
                  onClick={handleCopySecret}
                  aria-label="Copy setup key"
                >
                  {copiedSecret ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="mfa-activate-code" className="text-sm font-medium">
              Enter 6-Digit Code to Activate
            </label>
            <Input
              id="mfa-activate-code"
              placeholder="123456"
              className="tracking-widest"
              {...form.register("code")}
            />
            {form.formState.errors.code ? (
              <p role="alert" className="text-xs text-destructive">
                {form.formState.errors.code.message}
              </p>
            ) : null}
          </div>

          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Activating...
              </>
            ) : (
              "Verify & Enable MFA"
            )}
          </Button>
        </form>
      )}
    </div>
  );
}

export default function MFASetupPage() {
  return (
    <AuthShell
      title="Two-Factor Setup"
      description="Mandatory for Super Admin and policy-enforced staff accounts."
      badge={<StatusBadge variant="warning">MFA Enrollment</StatusBadge>}
    >
      <React.Suspense fallback={<div className="h-32" />}>
        <MFASetupInner />
      </React.Suspense>
    </AuthShell>
  );
}
