"use client";

import { useQuery } from "@tanstack/react-query";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FarmerPortalShell, useFarmerLang } from "@/features/farmer-portal/farmer-portal-shell";
import { farmerPortalService } from "@/services/whatsapp.service";

export default function FarmerProfilePage() {
  const [lang, setLang] = useFarmerLang();

  const profileQuery = useQuery({
    queryKey: ["farmer-portal-profile"],
    queryFn: () => farmerPortalService.getProfile(),
  });

  const p = profileQuery.data;

  return (
    <FarmerPortalShell lang={lang} onToggleLang={() => setLang(lang === "hi" ? "en" : "hi")}>
      <div className="mx-auto max-w-xl space-y-6">
        <h1 className="text-2xl font-bold tracking-tight">
          {lang === "hi" ? "किसान प्रोफ़ाइल" : "Farmer Profile"}
        </h1>
        {p ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {p.full_name} ({p.farmer_code})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div>
                <span className="text-muted-foreground">
                  {lang === "hi" ? "मोबाइल:" : "Mobile:"}
                </span>{" "}
                {p.mobile_number}
              </div>
              <div>
                <span className="text-muted-foreground">
                  {lang === "hi" ? "गाँव / जिला:" : "Village / District:"}
                </span>{" "}
                {p.village}, {p.district}
              </div>
              <div>
                <span className="text-muted-foreground">
                  {lang === "hi" ? "पिकअप पता:" : "Pickup Address:"}
                </span>{" "}
                {p.pickup_address}
              </div>
              <div>
                <span className="text-muted-foreground">
                  {lang === "hi" ? "संपर्क माध्यम:" : "Communication:"}
                </span>{" "}
                {p.preferred_communication} ({p.preferred_language})
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </FarmerPortalShell>
  );
}
