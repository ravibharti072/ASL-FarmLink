import { LegalPageLayout } from "@/components/shared/legal-page-layout";

export default function TermsOfServicePage() {
  return (
    <LegalPageLayout
      title="Terms of Service"
      subtitle="Commercial terms governing use of the ASL FarmLink managed B2B supply chain platform."
      lastUpdated="December 2026"
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">1. Managed B2B Platform</h2>
        <p>
          ASL FarmLink (operated by Aerostate Lab) is a managed B2B agricultural procurement
          and distribution platform serving commercial buyers (restaurants, hotels, cafes,
          caterers, and retailers) and partner farmers. It is not an open peer-to-peer
          marketplace. All orders, purchase orders, invoices, and payouts are coordinated
          through ASL FarmLink operations.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">2. Accounts &amp; Security</h2>
        <p>
          Users must maintain the confidentiality of their login credentials, one-time
          passwords (OTPs), and multi-factor authentication devices. Actions taken through
          an authenticated account are deemed authorized by the registered business or
          partner. You must promptly notify ASL FarmLink of any suspected unauthorized
          access.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">3. Orders, Cutoff Times &amp; Pricing</h2>
        <p>
          Orders placed before the daily order cutoff time (IST) are scheduled for the next
          available delivery cycle. Minimum order values, daily selling prices, and applicable
          GST rates are snapshotted at order confirmation. Advance orders placed after the
          cutoff are scheduled for the subsequent delivery date.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">4. Returnable Crates &amp; Packaging</h2>
        <p>
          Crates, trays, and other returnable packaging issued by ASL FarmLink remain our
          property unless expressly sold. Customers, farmers, and drivers are responsible
          for returning issued returnable packaging in usable condition. Unreturned or
          damaged crates may be billed against the account ledger.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">5. Invoicing, Credit &amp; Payments</h2>
        <p>
          GST tax invoices are issued in Indian Rupees (INR) according to agreed payment
          terms (immediate, daily, weekly, or credit limit). Overdue balances may result in
          temporary order holds until settled. Farmer payouts are settled against verified
          received quantities recorded in the immutable farmer ledger.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">6. Governing Law</h2>
        <p>
          These Terms are governed by the laws of India. Any disputes shall be subject to
          the exclusive jurisdiction of the competent courts where Aerostate Lab&apos;s
          registered office is located.
        </p>
      </section>
    </LegalPageLayout>
  );
}
