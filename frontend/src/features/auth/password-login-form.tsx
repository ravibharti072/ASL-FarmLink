"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, Loader2, Lock, User } from "lucide-react";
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
import { loginSchema } from "@/schemas/auth";
import { ApiClientError } from "@/services/api-client";
import { authService } from "@/services/auth.service";

type LoginValues = z.infer<typeof loginSchema>;

interface PasswordLoginFormProps {
  language?: SupportedLanguage;
  showForgotPassword?: boolean;
}

export function PasswordLoginForm({
  language = "en",
  showForgotPassword = true,
}: PasswordLoginFormProps) {
  const t = getAuthTranslations(language);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refetchMe } = useAuth();
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      const res = await authService.login(values);
      await refetchMe();

      const safeRedirect = sanitizeRedirectPath(searchParams.get("redirect"));
      if (res.mfa_enrollment_required) {
        router.push(
          safeRedirect
            ? `/mfa-setup?redirect=${encodeURIComponent(safeRedirect)}`
            : "/mfa-setup",
        );
        return;
      }
      if (res.mfa_required && !res.user.mfa_verified) {
        router.push(
          safeRedirect
            ? `/mfa-verify?redirect=${encodeURIComponent(safeRedirect)}`
            : "/mfa-verify",
        );
        return;
      }

      router.push(safeRedirect ?? getPortalHomeForUser(res.user));
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 403 && err.message.toLowerCase().includes("suspended")) {
          router.push("/suspended");
          return;
        }
        if (err.status === 403 && err.message.toLowerCase().includes("approval")) {
          router.push("/pending-approval");
          return;
        }
        setServerError(err.message);
      } else {
        setServerError("Unable to sign in. Please try again.");
      }
    }
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {serverError}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="identifier" className="text-xs font-medium text-foreground">
          {t.identifierLabel}
        </label>
        <div className="relative">
          <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="identifier"
            type="text"
            autoComplete="username"
            className="h-10 rounded-lg border-input bg-card pl-9 focus-visible:border-secondary focus-visible:ring-secondary/20"
            {...form.register("identifier")}
          />
        </div>
        {form.formState.errors.identifier ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.identifier.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="password" className="text-xs font-medium text-foreground">
            {t.passwordLabel}
          </label>
          {showForgotPassword ? (
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-primary hover:underline"
            >
              {t.forgotPasswordLink}
            </Link>
          ) : null}
        </div>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            className="h-10 rounded-lg border-input bg-card pl-9 pr-10 focus-visible:border-secondary focus-visible:ring-secondary/20"
            {...form.register("password")}
          />
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        {form.formState.errors.password ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.password.message}
          </p>
        ) : null}
      </div>

      <Button
        type="submit"
        className="mt-1 h-[42px] w-full rounded-lg font-bold"
        disabled={form.formState.isSubmitting}
      >
        {form.formState.isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {t.signingIn}
          </>
        ) : (
          <>
            {t.signInButton}
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </Button>
    </form>
  );
}
