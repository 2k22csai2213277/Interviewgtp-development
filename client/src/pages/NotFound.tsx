import { Link } from "react-router-dom";
import { Home } from "lucide-react";
import { PageWrapper } from "../components/layout/PageWrapper";
import { buttonStyles } from "../components/ui/Button";

export default function NotFound() {
  return (
    <PageWrapper className="bg-canvas text-ink">
      <div className="mx-auto flex min-h-[calc(100vh-78px)] max-w-2xl flex-col items-center justify-center px-4 text-center">
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-accent-text">404</p>
        <h1 className="summit-section-title mt-3 !text-4xl">
          Page <span className="summit-section-italic">not found.</span>
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          This route does not exist or has moved. Return to your workspace to continue practicing.
        </p>
        <Link
          to="/dashboard"
          className={buttonStyles({ variant: "primary", className: "mt-6 rounded-full px-6" })}
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          Go to dashboard
        </Link>
      </div>
    </PageWrapper>
  );
}
