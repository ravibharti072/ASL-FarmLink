import { redirect } from "next/navigation";

export default function LegacyOrderSummaryRedirectPage() {
  redirect("/admin/reports");
}
