"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Smartphone } from "lucide-react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import {
  getPortalHomeForUser,
  sanitizeRedirectPath,
  useAuth,
} from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAuthTranslations, type SupportedLanguage } from "@/lib/i18n";
import { otpRequestSchema, otpVerifySchema } from "@/schemas/auth";
import { ApiClientError } from "@/services/api-client";
import { authService } from "@/services/auth.service";

type OtpReqValues = z.infer<typeof otpRequestSchema>;
type OtpVerifyValues = z.infer<typeof otpVerifySchema>;

interface OtpLoginFormProps {
  language?: SupportedLanguage;
  largeControls?: boolean;
}

export function OtpLoginForm({
  language = "en",
  largeControls = false,
}: OtpLoginFormProps) {
  const t = getAuthTranslations(language);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refetchMe } = useAuth();
  const [step, setStep] = React.useState<"request" | "verify">("request");
  const [identifier, setIdentifier] = React.useState("");
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const reqForm = useForm<OtpReqValues>({
    resolver: zodResolver(otpRequestSchema),
    defaultValues: { identifier: "" },
  });

  const verifyForm = useForm<OtpVerifyValues>({
    resolver: zodResolver(otpVerifySchema),
    defaultValues: { identifier: "", otp_code: "" },
  });

  const handleRequestOtp = async (values: OtpReqValues) => {
    setErrorMessage(null);
    setInfoMessage(null);
    try {
      const res = await authService.requestOtp({
        identifier: values.identifier,
        purpose: "login",
      });
      setIdentifier(values.identifier);
      verifyForm.setValue("identifier", values.identifier);
      setInfoMessage(res.message);
      setStep("verify");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : "Unable to send verification code.",
      );
    }
  };

  const handleVerifyOtp = async (values: OtpVerifyValues) => {
    setErrorMessage(null);
    try {
      const res = await authService.verifyOtp({
        identifier,
        otp_code: values.otp_code,
      });
      await refetchMe();
      if (res.mfa_enrollment_required) {
        router.push("/mfa-setup");
        return;
      }
      if (res.mfa_required && !res.user.mfa_verified) {
        router.push("/mfa-verify");
        return;
      }
      const safeRedirect = sanitizeRedirectPath(searchParams.get("redirect"));
      router.push(safeRedirect ?? getPortalHomeForUser(res.user));
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 403) {
        const msg = err.message.toLowerCase();
        if (msg.includes("suspended")) {
          router.push("/suspended");
          return;
        }
        if (msg.includes("pending")) {
          router.push("/pending-approval");
          return;
        }
      }
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : "Invalid or expired verification code.",
      );
    }
  };

  const inputClass = largeControls ? "h-12 text-base" : "";
  const buttonSize = largeControls ? "lg" : "default";

  return (
    <div className="space-y-4">
      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {errorMessage}
        </div>
      ) : null}
      {infoMessage ? (
        <div className="rounded-md border border-secondary/40 bg-secondary/10 px-3 py-2 text-xs text-foreground">
          {infoMessage}
        </div>
      ) : null}

      {step === "request" ? (
        <form
          onSubmit={reqForm.handleSubmit(handleRequestOtp)}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <label htmlFor="otp-mobile" className="text-sm font-medium text-foreground">
              {t.mobileLabel}
            </label>
            <div className="relative">
              <Smartphone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="otp-mobile"
                type="tel"
                inputMode="tel"
                placeholder="+919876543210"
                className={`pl-9 ${inputClass}`}
                {...reqForm.register("identifier")}
              />
            </div>
            {reqForm.formState.errors.identifier ? (
              <p className="text-xs text-destructive">
                {reqForm.formState.errors.identifier.message}
              </p>
            ) : null}
          </div>

          <Button
            type="submit"
            size={buttonSize}
            className="w-full"
            disabled={reqForm.formState.isSubmitting}
          >
            {reqForm.formState.isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.sendingOtp}
              </>
            ) : (
              t.sendOtpButton
            )}
          </Button>
        </form>
      ) : (
        <form
          onSubmit={verifyForm.handleSubmit(handleVerifyOtp)}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <label htmlFor="otp-code" className="text-sm font-medium text-foreground">
              {t.otpLabel}
            </label>
            <Input
              id="otp-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              className={`tracking-widest ${inputClass}`}
              {...verifyForm.register("otp_code")}
            />
            {verifyForm.formState.errors.otp_code ? (
              <p className="text-xs text-destructive">
                {verifyForm.formState.errors.otp_code.message}
              </p>
            ) : null}
          </div>

          <Button
            type="submit"
            size={buttonSize}
            className="w-full"
            disabled={verifyForm.formState.isSubmitting}
          >
            {verifyForm.formState.isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.verifying}
              </>
            ) : (
              t.verifyOtpButton
            )}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full"
            onClick={() => {
              setStep("request");
              setErrorMessage(null);
            }}
          >
            Change mobile number
          </Button>
        </form>
      )}
    </div>
  );
}
