export type SupportedLanguage = "en" | "hi";

export interface AuthTranslations {
  brandTagline: string;
  staffLoginTitle: string;
  staffLoginSubtitle: string;
  customerLoginTitle: string;
  customerLoginSubtitle: string;
  farmerLoginTitle: string;
  farmerLoginSubtitle: string;
  driverLoginTitle: string;
  driverLoginSubtitle: string;
  identifierLabel: string;
  mobileLabel: string;
  passwordLabel: string;
  otpLabel: string;
  signInButton: string;
  sendOtpButton: string;
  verifyOtpButton: string;
  forgotPasswordLink: string;
  signingIn: string;
  sendingOtp: string;
  verifying: string;
  switchToHindi: string;
  switchToEnglish: string;
  backToOverview: string;
}

const EN: AuthTranslations = {
  brandTagline: "Connecting Farms. Empowering Businesses.",
  staffLoginTitle: "Staff & Admin Sign In",
  staffLoginSubtitle: "Sign in with your registered email or mobile number.",
  customerLoginTitle: "Commercial Customer Portal",
  customerLoginSubtitle: "Access your organization orders, branches, and invoices.",
  farmerLoginTitle: "Farmer Portal Sign In",
  farmerLoginSubtitle: "Simple sign in using your registered mobile number and OTP.",
  driverLoginTitle: "Driver Portal Sign In",
  driverLoginSubtitle: "Sign in to view your assigned pickup and delivery tasks.",
  identifierLabel: "Username",
  mobileLabel: "Registered Mobile Number",
  passwordLabel: "Password",
  otpLabel: "6-Digit Verification Code (OTP)",
  signInButton: "Sign In",
  sendOtpButton: "Send OTP",
  verifyOtpButton: "Verify & Sign In",
  forgotPasswordLink: "Forgot password?",
  signingIn: "Signing in...",
  sendingOtp: "Sending OTP...",
  verifying: "Verifying...",
  switchToHindi: "हिन्दी",
  switchToEnglish: "English",
  backToOverview: "Back to Platform Overview",
};

const HI: AuthTranslations = {
  brandTagline: "खेतों को जोड़ना। व्यवसायों को सशक्त बनाना।",
  staffLoginTitle: "स्टाफ एवं एडमिन लॉगिन",
  staffLoginSubtitle: "अपने पंजीकृत ईमेल या मोबाइल नंबर से लॉगिन करें।",
  customerLoginTitle: "व्यावसायिक ग्राहक पोर्टल",
  customerLoginSubtitle: "अपने ऑर्डर, शाखाएं और चालान देखें।",
  farmerLoginTitle: "किसान पोर्टल लॉगिन",
  farmerLoginSubtitle: "अपने पंजीकृत मोबाइल नंबर और ओटीपी (OTP) से आसानी से लॉगिन करें।",
  driverLoginTitle: "ड्राइवर पोर्टल लॉगिन",
  driverLoginSubtitle: "अपने पिकअप और डिलीवरी कार्य देखने के लिए लॉगिन करें।",
  identifierLabel: "यूज़रनेम",
  mobileLabel: "पंजीकृत मोबाइल नंबर",
  passwordLabel: "पासवर्ड",
  otpLabel: "6-अंकों का सत्यापन कोड (OTP)",
  signInButton: "लॉगिन करें",
  sendOtpButton: "ओटीपी भेजें",
  verifyOtpButton: "सत्यापित करें और लॉगिन करें",
  forgotPasswordLink: "पासवर्ड भूल गए?",
  signingIn: "लॉगिन हो रहा है...",
  sendingOtp: "ओटीपी भेजा जा रहा है...",
  verifying: "सत्यापन हो रहा है...",
  switchToHindi: "हिन्दी",
  switchToEnglish: "English",
  backToOverview: "मुख्य पृष्ठ पर वापस जाएं",
};

export function getAuthTranslations(lang: SupportedLanguage): AuthTranslations {
  return lang === "hi" ? HI : EN;
}
