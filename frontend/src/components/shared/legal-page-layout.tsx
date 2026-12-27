import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { AerostateLogo } from "@/components/shared/aerostate-logo";

interface LegalPageLayoutProps {
  title: string;
  subtitle: string;
  lastUpdated: string;
  children: React.ReactNode;
}

export function LegalPageLayout({
  title,
  subtitle,
  lastUpdated,
  children,
}: LegalPageLayoutProps) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <Link href="/login" className="flex items-center gap-3">
            <AerostateLogo size="sm" />
            <div>
              <p className="text-sm font-extrabold leading-tight text-foreground">
                ASL FarmLink
              </p>
              <p className="text-[11px] font-medium text-muted-foreground">
                Aerostate Lab
              </p>
            </div>
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Login
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="mb-8 space-y-2 border-b border-border pb-6">
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
          <p className="text-xs font-medium text-muted-foreground">
            Effective / Last updated: {lastUpdated}
          </p>
        </div>

        <article className="space-y-6 text-sm leading-relaxed text-foreground/90">
          {children}
        </article>

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6 text-xs text-muted-foreground">
          <p>&copy; {new Date().getFullYear()} Aerostate Lab — ASL FarmLink.</p>
          <nav className="flex flex-wrap gap-4 font-medium">
            <Link href="/terms" className="hover:text-foreground hover:underline">
              Terms of Service
            </Link>
            <Link href="/privacy" className="hover:text-foreground hover:underline">
              Privacy Policy
            </Link>
            <Link href="/refund-policy" className="hover:text-foreground hover:underline">
              Refund &amp; Claims Policy
            </Link>
          </nav>
        </footer>
      </main>
    </div>
  );
}
