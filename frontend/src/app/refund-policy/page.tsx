import { LegalPageLayout } from "@/components/shared/legal-page-layout";

export default function RefundPolicyPage() {
  return (
    <LegalPageLayout
      title="Refund, Returns & Quality Claim Policy"
      subtitle="Procedure for handling short-supply, damaged, or spoiled agricultural produce."
      lastUpdated="December 2026"
    >
      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">1. Inspection at Delivery</h2>
        <p>
          Because fresh agricultural produce is perishable, commercial buyers are requested
          to inspect delivered quantities and quality immediately upon delivery and note any
          visible shortage, damage, or discrepancy with the driver before signing or
          completing proof of delivery (POD).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">2. Eligible Quality Claims</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Short Supply:</strong> Delivered quantity is less than the confirmed
            invoiced quantity.
          </li>
          <li>
            <strong>Damaged / Spoiled Produce:</strong> Items arriving visibly damaged,
            crushed, or unfit for commercial use.
          </li>
          <li>
            <strong>Wrong Item:</strong> Incorrect produce variety or grade delivered.
          </li>
          <li>
            <strong>Crate Disputes:</strong> Discrepancies in dispatched vs. returned
            returnable packaging counts.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">3. Evidence &amp; Review Timeline</h2>
        <p>
          Claims should be raised within <strong>24 hours of delivery</strong> (or the same
          business day for leafy greens and highly perishable items) with clear photos and
          the order or invoice number. Our operations team reviews submitted claims and
          records an approved, rejected, or resolved outcome with notes.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">4. Credit Notes &amp; Refunds</h2>
        <p>
          Approved claims are settled primarily via an immutable <strong>GST Credit Note</strong>{" "}
          issued against the original invoice (with matching CGST/SGST/IGST treatment) or
          adjustment against the next billing cycle. Original invoices are never overwritten
          in order to preserve GST audit integrity.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-foreground">5. Exclusions</h2>
        <p>
          Claims arising from improper storage, refrigeration failure, or delayed handling
          after signed delivery are not eligible for credit or replacement.
        </p>
      </section>
    </LegalPageLayout>
  );
}
