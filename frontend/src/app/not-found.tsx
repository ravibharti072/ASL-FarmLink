import Link from "next/link";

import { Button } from "@/components/ui/button";
import { AuthShell } from "@/features/auth/auth-shell";

export default function NotFoundPage() {
  return (
    <AuthShell
      title="Page Not Found"
      description="The requested ASL FarmLink page does not exist."
    >
      <div className="text-center">
        <Button asChild className="w-full">
          <Link href="/">Return to Platform Overview</Link>
        </Button>
      </div>
    </AuthShell>
  );
}
