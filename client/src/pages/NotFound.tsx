import { Link } from "react-router-dom";
import { Home } from "lucide-react";
import { PageWrapper } from "../components/layout/PageWrapper";
import { buttonStyles } from "../components/ui/Button";

export default function NotFound() {
  return (
    <PageWrapper className="bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto flex min-h-[calc(100vh-64px)] max-w-2xl flex-col items-center justify-center px-4 text-center">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          404
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-slate-950 dark:text-white">
          Page not found
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-400">
          This route does not exist or has moved. Return to your workspace to continue practicing.
        </p>
        <Link to="/dashboard" className={buttonStyles({ variant: "primary", className: "mt-6" })}>
          <Home className="h-4 w-4" />
          Go to dashboard
        </Link>
      </div>
    </PageWrapper>
  );
}
