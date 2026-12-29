import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { PageWrapper } from "./PageWrapper";
import { Card, CardContent } from "../ui/Card";

interface LegalDocumentProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export const LegalDocument = ({ title, subtitle, children }: LegalDocumentProps) => (
  <PageWrapper className="min-h-[calc(100vh-64px)] bg-slate-50 py-10 dark:bg-slate-950">
    <div className="mx-auto max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">
          Legal &amp; Compliance
        </p>
        <h1 className="font-display text-3xl font-bold text-slate-950 dark:text-white">{title}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
      </div>

      <Card>
        <CardContent className="space-y-6 text-sm leading-6 text-slate-700 dark:text-slate-300">
          {children}
        </CardContent>
      </Card>

      <nav
        aria-label="Legal documents"
        className="flex flex-wrap gap-6 text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        <Link className="hover:text-slate-950 dark:hover:text-white" to="/terms">
          Terms of Service
        </Link>
        <Link className="hover:text-slate-950 dark:hover:text-white" to="/privacy">
          Privacy &amp; AI Processing Policy
        </Link>
        <Link className="hover:text-slate-950 dark:hover:text-white" to="/refund">
          Refund Policy
        </Link>
      </nav>
    </div>
  </PageWrapper>
);
