import { LegalPageLayout } from "@/components/shared/legal-page-layout";

export default function PrivacyPolicyPage() {
  return (
    <LegalPageLayout
      title="Privacy Policy"
      subtitle="How ASL FarmLink collects, protects, and processes personal and business information."
      lastUpdated="December 2026"
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">1. Information We Collect</h2>
        <p>
          We collect only the information required to operate B2B procurement, logistics,
          and compliance workflows: contact names, mobile numbers, business addresses, GSTIN,
          order and delivery records, proof-of-delivery (POD) photos, farmer payout bank/UPI
          details, and KYC documents (such as Aadhaar, PAN, FSSAI, or GST certificates).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">2. How We Use Information</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Fulfilling commercial orders, farmer purchase orders, and route deliveries.</li>
          <li>Generating GST invoices, credit notes, and farmer settlement records.</li>
          <li>Verifying KYC compliance and delivery proof-of-delivery records.</li>
          <li>Sending transactional OTPs, order updates, and operational alerts.</li>
          <li>Maintaining audit trails and preventing unauthorized access or fraud.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">3. WhatsApp &amp; SMS Communications</h2>
        <p>
          By providing your mobile number during onboarding, you consent to receive
          transactional SMS, email, and WhatsApp Business notifications related to orders,
          purchase orders, deliveries, and invoices. You may opt out of WhatsApp messages
          at any time by replying <strong>STOP</strong>.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">4. Security &amp; Access Controls</h2>
        <p>
          Passwords are stored using Argon2id hashing, admin MFA secrets are encrypted at
          rest, bank/UPI fields are masked unless accessed by authorized finance roles, and
          all uploaded KYC and POD files are served strictly behind authenticated,
          role-checked endpoints. Sensitive secrets are redacted from application logs.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">5. Data Retention &amp; Rights</h2>
        <p>
          Financial ledgers, invoices, and statutory tax records are retained for the period
          required by applicable Indian tax and accounting laws. To request correction,
          export, or deletion of eligible personal data under India&apos;s DPDP Act, 2023,
          contact your ASL FarmLink account administrator or grievance officer.
        </p>
      </section>
    </LegalPageLayout>
  );
}
