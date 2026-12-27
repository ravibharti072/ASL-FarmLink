import { z } from "zod";

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, "Enter your username"),
  password: z.string().min(1, "Enter your password").max(128),
});

export const otpRequestSchema = z.object({
  identifier: z.string().trim().min(10, "Enter a valid 10-digit or E.164 mobile number"),
});

export const otpVerifySchema = z.object({
  identifier: z.string().trim().min(10),
  otp_code: z.string().trim().min(4, "Enter the verification code").max(10),
});

export const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(3, "Enter your registered email or mobile number"),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, "Reset token is required"),
    new_password: z
      .string()
      .min(10, "Password must be at least 10 characters")
      .max(128),
    confirm_password: z.string(),
  })
  .refine((d) => d.new_password === d.confirm_password, {
    message: "Passwords do not match",
    path: ["confirm_password"],
  });

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, "Current password is required"),
    new_password: z
      .string()
      .min(10, "New password must be at least 10 characters")
      .max(128),
    confirm_password: z.string(),
  })
  .refine((d) => d.new_password === d.confirm_password, {
    message: "Passwords do not match",
    path: ["confirm_password"],
  });

export const acceptInvitationSchema = z
  .object({
    token: z.string().trim().min(16, "Invitation token is required"),
    password: z
      .string()
      .min(10, "Password must be at least 10 characters")
      .max(128),
    confirm_password: z.string(),
    preferred_language: z.enum(["en", "hi"]).default("en"),
  })
  .refine((d) => d.password === d.confirm_password, {
    message: "Passwords do not match",
    path: ["confirm_password"],
  });

export const mfaCodeSchema = z.object({
  code: z.string().trim().min(6, "Enter your 6-digit code or recovery code").max(20),
});
